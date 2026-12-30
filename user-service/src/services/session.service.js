const { randomUUID } = require('crypto');
const jwt = require('jsonwebtoken');
const { redis } = require('../config/redis');
const { config } = require('../config');
const { generateAccessToken, generateRefreshToken, verifyRefreshToken } = require('../utils/auth');
const prisma = require('../config/prisma');
const { UnauthorizedError, ForbiddenError } = require('../utils/error');

const key = id => 'sessions:' + id;
const expired = () => new UnauthorizedError('Please sign in again', 'SESSION_EXPIRED');

async function start(userId, deviceId) {
     const sid = randomUUID();
     const refreshToken = generateRefreshToken(userId, sid);
     const { jti, exp } = jwt.decode(refreshToken);
     const record = JSON.stringify({ jti, exp, deviceId, startedAt: Date.now() });
     // Serialize session creation with account suspension and role changes.
     await prisma.$transaction(async tx => {
          const [user] = await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
          if (!user) throw expired();
          const access = await tx.accountAccess.findUnique({ where: { userId } });
          if (access?.suspended) throw new ForbiddenError('Account suspended', 'ACCOUNT_SUSPENDED');
          await redis.multi().hset(key(userId), sid, record).expire(key(userId), config.REFRESH_TOKEN_EXP_SEC).exec();
     });
     return { accessToken: generateAccessToken(userId, sid), refreshToken };
}

// A concurrent logout or password reset must win against an in-flight refresh.
async function exchange(token, deviceId, logout = false) {
     let payload;
     try { payload = verifyRefreshToken(token); } catch { throw expired(); }
     const { id, jti, sid } = payload;
     if (!sid || !id || !jti) throw expired();
     const raw = await redis.hget(key(id), sid);
     const session = JSON.parse(raw);
     if (session?.jti !== jti || session.deviceId !== deviceId) {
          if (logout) return false;
          throw expired();
     }
     const nextToken = logout ? null : generateRefreshToken(id, sid);
     const next = logout ? '' : JSON.stringify({
          deviceId, startedAt: session.startedAt, jti: jwt.decode(nextToken).jti, exp: jwt.decode(nextToken).exp,
     });
     const changed = await redis.eval(`
          if redis.call('HGET', KEYS[1], ARGV[1]) ~= ARGV[2] then return 0 end
          if ARGV[3] == '' then return redis.call('HDEL', KEYS[1], ARGV[1]) end
          redis.call('HSET', KEYS[1], ARGV[1], ARGV[3])
          redis.call('EXPIRE', KEYS[1], ARGV[4])
          return 1
     `, 1, key(id), sid, raw, next, config.REFRESH_TOKEN_EXP_SEC);
     if (logout) return !!changed;
     if (!changed) throw expired();
     return { newAccessToken: generateAccessToken(id, sid), newRefreshToken: nextToken };
}

async function list(id, current) {
     const records = await redis.hgetall(key(id));
     const sessions = [];
     for (const [sid, raw] of Object.entries(records)) {
          const { exp, startedAt } = JSON.parse(raw);
          if (exp * 1000 > Date.now()) sessions.push({ id: sid, current: current === sid, startedAt });
          else await redis.hdel(key(id), sid);
     }
     return sessions.sort((a, b) => b.startedAt - a.startedAt);
}

module.exports = {
     start, list, rotate: exchange,
     logout: (token, device) => exchange(token, device, true),
     revoke: (id, sid) => redis.hdel(key(id), sid),
     revokeAll: id => redis.del(key(id), 'user:' + id),
};
