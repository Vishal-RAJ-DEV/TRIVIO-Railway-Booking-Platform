const { ConflictError, BadRequestError, ForbiddenError, UnauthorizedError } = require("../utils/error")
const {generateAndStoreOtp, verifyOtp} = require('../utils/otp');
const {generateAccessToken, generateRefreshToken, verifyRefreshToken} = require('../utils/auth');
const notificationProducer = require('../kafka/producer/notification.producer')
const bcrypt = require('bcrypt');
const prisma = require('../config/prisma');
const {redis} = require('../config/redis');
const { config } = require("../config");
const logger = require('../config/logger');
const jwt = require('jsonwebtoken');
const {OAuth2Client} = require("google-auth-library");
const client = new OAuth2Client(config.GOOGLE_CLIENT_ID);

const sendOTP = async(firstName, lastName, email, password) =>{
     const existingUser = await prisma.user.findUnique({
          where: {email}
     })

     if(existingUser){
          throw new ConflictError("user already exists");
     }
     const hashedPassword = await bcrypt.hash(password, 12);
     const meta = {firstName, lastName, email, hashedPassword};
     const {otp, otpSessionId} = await generateAndStoreOtp(meta);
     await notificationProducer.sendOtpEmail(email, otp, (config.OTP_TTL) / 60);
     logger.info(`OTP email queued for : ${email}`);
     return {otpSessionId}
}

const verifyOTP = async(otp, otpSessionId) =>{
     const meta = await verifyOtp(otp, otpSessionId);
     if(meta === null){
          throw new BadRequestError("Invalid or expired OTP", "OTP_INVALID");
     }
     const user = await prisma.user.create({
          data: {
               firstName: meta.firstName,
               lastName: meta.lastName,
               email: meta.email,
               password: meta.hashedPassword,
               emailVerified: true
          }
     })

     await notificationProducer.sendWelcomeEmail(meta.email, meta.firstName);
     logger.info(`Welcome email queued for ${meta.email}`);
     const { password: _password, ...safeUser } = user;
     return safeUser;
     
}

const login = async(email, password, deviceId) =>{
     const existingUser = await prisma.user.findUnique({
          where: {email}
     })
     if(!existingUser){
          throw new UnauthorizedError("Invalid email or password", "INVALID_CREDENTIALS");
     }
     if(!existingUser.password){
          throw new BadRequestError(
               "This account was created with Google. Please sign in with Google.",
               "OAUTH_ONLY_ACCOUNT"
          );
     }
     const doesPasswordMatch = await bcrypt.compare(password, existingUser.password);
     if(!doesPasswordMatch){
          throw new UnauthorizedError("Invalid email or password", "INVALID_CREDENTIALS");
     }
     const accessToken = generateAccessToken(existingUser.id);
     const refreshToken = generateRefreshToken(existingUser.id);
     const {jti} = jwt.decode(refreshToken);
     await redis.set(`refresh:${existingUser.id}:${deviceId}`, jti, 'EX', config.REFRESH_TOKEN_EXP_SEC);
     const {password: _password, ...safeUser} = existingUser;
     await redis.set(`user:${existingUser.id}`, JSON.stringify(safeUser), 'EX', config.REDIS_USER_TTL);
     return {accessToken, refreshToken, loggedInUser: safeUser};
}


const rotateRefreshToken = async(refreshToken, deviceId) =>{
     const payload = verifyRefreshToken(refreshToken);
     const {id: userId, jti} = payload;
     const storedJti = await redis.get(`refresh:${userId}:${deviceId}`);
     if(!storedJti){
          throw new ForbiddenError("Session Expired", "Login AGAIN")
     }
     if(storedJti !== jti){
          await redis.del(`refresh:${userId}:${deviceId}`);
          throw new ForbiddenError("Refresh token reused", "LOGIN AGAIN")
     }
     const newAccessToken = generateAccessToken(payload.id);
     const newRefreshToken = generateRefreshToken(payload.id);
     const {jti: newJti} = jwt.decode(newRefreshToken);
     await redis.set(`refresh:${payload.id}:${deviceId}`, newJti, 'EX', config.REFRESH_TOKEN_EXP_SEC);
     return {newAccessToken, newRefreshToken};
}

const verifyGoogleIdToken = async (idToken, deviceId) => {
     let payload;

     try {
          const ticket = await client.verifyIdToken({
               idToken,
               audience: config.GOOGLE_CLIENT_ID
          });
          payload = ticket.getPayload();
     } catch {
          // Verification errors can include the raw credential.
          logger.warn('Google ID token verification failed');
          throw new UnauthorizedError('Google sign-in token is invalid or expired', 'GOOGLE_TOKEN_INVALID');
     }

     if (!payload?.sub || !payload?.email || payload.email_verified !== true) {
          throw new UnauthorizedError('Google account must provide a verified email address', 'GOOGLE_EMAIL_NOT_VERIFIED');
     }

     const normalizedEmail = payload.email.trim().toLowerCase();
     const fullNameParts = String(payload.name || '').trim().split(/\s+/).filter(Boolean);
     const googleUser = {
          provider: 'google',
          providerId: payload.sub,
          email: normalizedEmail,
          firstName: payload.given_name || fullNameParts[0] || 'Google',
          lastName: payload.family_name || fullNameParts.slice(1).join(' ') || ''
     };

     let user;
     try {
          user = await prisma.$transaction(async (tx) => {
               const googleAuth = await tx.authProvider.findUnique({
                    where: {
                         provider_providerId: {
                              provider: googleUser.provider,
                              providerId: googleUser.providerId
                         }
                    },
                    include: { user: true }
               });

               if (googleAuth) return googleAuth.user;

               const existingUser = await tx.user.findFirst({
                    where: { email: { equals: googleUser.email, mode: 'insensitive' } },
                    include: { AuthProviders: true }
               });

               if (existingUser) {
                    const linkedGoogleProvider = existingUser.AuthProviders.find(
                         (provider) => provider.provider === googleUser.provider
                    );

                    if (linkedGoogleProvider && linkedGoogleProvider.providerId !== googleUser.providerId) {
                         throw new ConflictError(
                              'This account is already linked to a different Google account.',
                              'GOOGLE_ACCOUNT_ALREADY_LINKED'
                         );
                    }

                    if (!linkedGoogleProvider) {
                         // Google may have verified a third-party mailbox only at signup.
                         // Existing links are resolved above by Google's stable subject ID.
                         if (!normalizedEmail.endsWith('@gmail.com') && !payload.hd) {
                              throw new ConflictError(
                                   'Sign in with your existing email and password to access this account.',
                                   'GOOGLE_LINK_REQUIRES_VERIFICATION'
                              );
                         }
                         await tx.authProvider.create({
                              data: {
                                   provider: googleUser.provider,
                                   providerId: googleUser.providerId,
                                   userId: existingUser.id
                              }
                         });
                    }

                    return existingUser;
               }

               return tx.user.create({
                    data: {
                         email: googleUser.email,
                         firstName: googleUser.firstName,
                         lastName: googleUser.lastName,
                         emailVerified: true,
                         AuthProviders: {
                              create: {
                                   provider: googleUser.provider,
                                   providerId: googleUser.providerId
                              }
                         }
                    }
               });
          });
     } catch (error) {
          if (error.code === 'P2002') {
               throw new ConflictError(
                    'This Google account is already linked to another user.',
                    'GOOGLE_ACCOUNT_ALREADY_LINKED'
               );
          }
          throw error;
     }

     const accessToken = generateAccessToken(user.id);
     const refreshToken = generateRefreshToken(user.id);
     const { jti } = jwt.decode(refreshToken);
     await redis.set(`refresh:${user.id}:${deviceId}`, jti, 'EX', config.REFRESH_TOKEN_EXP_SEC);
     const { password: _password, AuthProviders: _authProviders, ...safeUser } = user;
     await redis.set(`user:${user.id}`, JSON.stringify(safeUser), 'EX', config.REDIS_USER_TTL);
     return { accessToken, refreshToken, loggedInUser: safeUser };
};

const revokeRefreshToken = async (refreshToken, deviceId) => {
     const payload = verifyRefreshToken(refreshToken);
     if (!payload?.id || !payload?.jti) return false;

     const key = "refresh:" + payload.id + ":" + deviceId;
     const storedJti = await redis.get(key);
     if (storedJti !== payload.jti) return false;

     await redis.del(key);
     return true;
};

module.exports = {sendOTP, verifyOTP, login, rotateRefreshToken, revokeRefreshToken, verifyGoogleIdToken}
