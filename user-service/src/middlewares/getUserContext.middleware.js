const { UnauthorizedError } = require('../utils/error');
const { verifyAccessToken } = require('../utils/auth');
const { redis } = require('../config/redis');
const asyncHandler = require('../utils/asyncHandler');

const getUserContext = asyncHandler(async (req, res, next) => {
     const token = req.headers.authorization?.replace(/^Bearer /, '') || req.cookies?.accessToken;
     let payload;
     try { payload = verifyAccessToken(token); } catch {
          throw new UnauthorizedError('Sign in to access your account');
     }
     const { id, sid } = payload;
     if (!sid || id !== req.headers['x-user-id'] || !await redis.hexists('sessions:' + id, sid)) {
          throw new UnauthorizedError('Session expired');
     }
     req.user = { id, sid };
     res.set('Cache-Control', 'no-store');
     next();
});

module.exports = { getUserContext };
