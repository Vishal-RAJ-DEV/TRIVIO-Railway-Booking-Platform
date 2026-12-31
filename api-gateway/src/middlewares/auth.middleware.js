const { redis } = require('../config/redis');
const jwt = require('jsonwebtoken');
const { config } = require('../config');
const { UnauthorizedError, ServiceUnavailableError } = require('../utils/error');

/**
 * Middleware to verify access token from Authorization header
 * This is going to be our authentication mechanism which will authenticate user
 * Extracts user ID and attaches it to request headers for downstream services
 */
async function requireAuth(req, res, next) {
     try {
          let accessToken;

          // 1. Try Authorization header (service-to-service / mobile clients)
          const authHeader = req.headers.authorization;
          if (authHeader && authHeader.startsWith('Bearer ')) {
               accessToken = authHeader.split(' ')[1];
          }

          // 2. Fall back to httpOnly cookie (browser clients)
          if (!accessToken && req.cookies) {
               accessToken = req.cookies.accessToken;
          }

          if (!accessToken) {
               throw new UnauthorizedError('Authorization token missing');
          }

          // Verify access token
          const payload = jwt.verify(accessToken, config.JWT_ACCESS_SECRET, { algorithms: ['HS256'] });

          if (typeof payload.id !== 'string' || !payload.id || typeof payload.sid !== 'string' || !payload.sid ||
               !Number.isFinite(payload.exp)) {
               throw new UnauthorizedError('Invalid token payload');
          }

          const active = await redis.hexists('sessions:' + payload.id, payload.sid).catch(() => {
               throw new ServiceUnavailableError('Session verification unavailable');
          });
          if (!active) throw new UnauthorizedError('Session is no longer active');

          // Attach user context to request for downstream services
          req.user = {
               id: payload.id,
          };

          // Add user ID to headers for proxied requests
          req.headers['x-user-id'] = payload.id.toString();


          next();
     } catch (err) {
          if (err.name === 'TokenExpiredError') {
               return next(new UnauthorizedError('Access token expired', 'TOKEN_EXPIRED'));
          }
          if (err.name === 'JsonWebTokenError') {
               return next(new UnauthorizedError('Invalid access token', 'TOKEN_INVALID'));
          }
          return next(err);
     }
}

module.exports = { requireAuth };