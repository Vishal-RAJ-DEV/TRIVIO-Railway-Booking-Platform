const { randomUUID } = require('node:crypto');
const { redis } = require('../config/redis');
const { config } = require('../config');
const { TooManyRequestsError, ServiceUnavailableError } = require('../utils/error');
const logger = require('../config/logger');

// One clock and one atomic admission decision across gateway instances.
// Rejected requests neither consume storage nor postpone the reset.
const admit = `
local clock = redis.call('TIME')
local now = clock[1] * 1000 + math.floor(clock[2] / 1000)
local window = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
local count = redis.call('ZCARD', KEYS[1])
local allowed = 0
if count < limit then
     redis.call('ZADD', KEYS[1], now, ARGV[3])
     redis.call('PEXPIRE', KEYS[1], window)
     count = count + 1
     allowed = 1
end
local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
return {allowed, math.max(0, limit - count), tonumber(oldest[2]) + window, now}
`;

function limiter(keyFor, max, windowMs) {
     if (![max, windowMs].every(value => Number.isSafeInteger(value) && value > 0)) {
          throw new Error('Rate limits require positive integer values');
     }
     return async (req, res, next) => {
          const key = keyFor(req);
          if (!key) return next();
          let result;
          try {
               result = await redis.eval(admit, 1, key, windowMs, max, randomUUID());
          } catch {
               logger.warn('Rate limit store unavailable');
               return next(new ServiceUnavailableError('Request limits unavailable. Please retry shortly.'));
          }
          const [allowed, remaining, reset, now] = result;
          res.setHeader('X-RateLimit-Limit', max);
          res.setHeader('X-RateLimit-Remaining', remaining);
          res.setHeader('X-RateLimit-Reset', new Date(reset).toISOString());
          if (!allowed) {
               const seconds = Math.max(1, Math.ceil((reset - now) / 1000));
               res.setHeader('Retry-After', seconds);
               return next(new TooManyRequestsError('Too many requests. Retry in ' + seconds + ' seconds.', seconds));
          }
          next();
     };
}

const ip = req => req.ip || req.socket.remoteAddress;
const ipRateLimit = ({ max = config.RATE_LIMIT_MAX_REQUESTS, windowMs = config.RATE_LIMIT_WINDOW_MS } = {}) =>
     limiter(req => 'ratelimit:ip:' + ip(req), max, windowMs);
const userRateLimit = ({ max = config.RATE_LIMIT_MAX_REQUESTS * 10, windowMs = config.RATE_LIMIT_WINDOW_MS } = {}) =>
     limiter(req => req.user?.id && 'ratelimit:user:' + req.user.id, max, windowMs);
const endpointRateLimit = (max, windowMs) =>
     limiter(req => ['ratelimit', 'endpoint', req.method, req.route.path, ip(req)].join(':'), max, windowMs);
const combinedRateLimit = (ipOptions, userOptions) => [ipRateLimit(ipOptions), userRateLimit(userOptions)];

module.exports = { ipRateLimit, userRateLimit, endpointRateLimit, combinedRateLimit };
