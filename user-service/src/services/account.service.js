const bcrypt = require('bcrypt');
const { randomUUID } = require('crypto');
const prisma = require('../config/prisma');
const { redis } = require('../config/redis');
const { config } = require('../config');
const { BadRequestError, NotFoundError } = require('../utils/error');
const sessions = require('./session.service');
const { generateAndStoreOtp, verifyOtp } = require('../utils/otp');
const notifications = require('../kafka/producer/notification.producer');

function name(value, optional = false) {
     if (typeof value !== 'string' || (!optional && !value.trim()) ||
          value.length > 100 || /[<>\x00-\x1f]/.test(value)) throw new BadRequestError('Enter a valid name');
     return value.trim();
}

async function updateProfile(id, input) {
     const { firstName, lastName, preferredBerth, language, confirmationEmails } = input;
     const data = {};
     if (firstName !== undefined) data.firstName = name(firstName);
     if (lastName !== undefined) data.lastName = name(lastName, true);
     if ([null, 'LOWER', 'MIDDLE', 'UPPER', 'SIDE_LOWER', 'SIDE_UPPER'].includes(preferredBerth)) {
          data.preferredBerth = preferredBerth;
     }
     if (['en', 'hi'].includes(language)) data.language = language;
     if (typeof input.offerEmails === 'boolean') data.offerEmails = input.offerEmails;
     if (typeof confirmationEmails === 'boolean') data.confirmationEmails = confirmationEmails;
     if (!Object.keys(data).length || Object.keys(input).some(key => !Object.hasOwn(data, key))) {
          throw new BadRequestError('Invalid profile fields');
     }
     const user = await prisma.user.update({ where: { id }, data, omit: { password: true } });
     await redis.del('user:' + id);
     return user;
}

const fields = { id: true, name: true, age: true, gender: true };
const passengers = userId => prisma.savedPassenger.findMany({
     where: { userId }, select: fields, orderBy: { name: 'asc' },
});

async function savePassenger(userId, id, input) {
     const { age, gender } = input;
     if (!Number.isInteger(age) || age < 1 || age > 120 || !['MALE', 'FEMALE', 'OTHER'].includes(gender)) {
          throw new BadRequestError('Enter a valid age and gender');
     }
     const data = { name: name(input.name), age, gender };
     if (!id) return prisma.savedPassenger.create({ data: { ...data, userId }, select: fields });
     const [passenger] = await prisma.savedPassenger.updateManyAndReturn({ where: { userId, id }, data, select: fields });
     if (!passenger) throw new NotFoundError('Passenger not found');
     return passenger;
}

async function removePassenger(userId, id) {
     const result = await prisma.savedPassenger.deleteMany({ where: { id, userId } });
     if (!result.count) throw new NotFoundError('Passenger not found');
}

async function security(id, sid) {
     const user = await prisma.user.findUniqueOrThrow({
          where: { id }, select: { password: true, AuthProviders: { select: { provider: true } } },
     });
     return {
          hasPassword: !!user.password, providers: user.AuthProviders.map(p => p.provider),
          sessions: await sessions.list(id, sid),
     };
}

function validatePassword(password) {
     if (typeof password !== 'string' || password.length < 10 || Buffer.byteLength(password) > 72) {
          throw new BadRequestError('Use at least 10 characters and at most 72 bytes');
     }
}

async function replacePassword(id, updatedAt, value) {
     const password = await bcrypt.hash(value, 12);
     const { count } = await prisma.user.updateMany({ where: { id, updatedAt }, data: { password } });
     if (!count) throw new BadRequestError('Account changed. Please start again.');
     await sessions.revokeAll(id);
}

async function changePassword(id, currentPassword, password) {
     validatePassword(password);
     const user = await prisma.user.findUniqueOrThrow({ where: { id } });
     if (!user.password || typeof currentPassword !== 'string' || !await bcrypt.compare(currentPassword, user.password)) {
          throw new BadRequestError('Check your current password');
     }
     await replacePassword(id, user.updatedAt, password);
}

async function requestReset(email) {
     if (typeof email !== 'string' || !email.trim()) throw new BadRequestError('Enter an email address');
     const user = await prisma.user.findUnique({ where: { email: email.trim() } });
     if (!user?.password || !user.emailVerified) return randomUUID();
     const { otp, otpSessionId } = await generateAndStoreOtp({
          purpose: 'reset', email: user.email, id: user.id, updatedAt: user.updatedAt,
     });
     await notifications.sendOtpEmail(user.email, otp, config.OTP_TTL / 60, 'reset');
     return otpSessionId;
}

async function resetPassword(session, otp, password) {
     validatePassword(password);
     const meta = session && await verifyOtp(otp, session, 'reset');
     if (!meta) throw new BadRequestError('Invalid or expired code');
     await replacePassword(meta.id, new Date(meta.updatedAt), password);
}

module.exports = { updateProfile, passengers, savePassenger, removePassenger, security, changePassword, requestReset, resetPassword };
