const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
require('dotenv').config();

test('isolated local Redis window admits exactly five concurrent requests', async t => {
     const { config } = require('../src/config');
     assert.equal(config.NODE_ENV, 'development');
     assert.ok(['localhost', '127.0.0.1'].includes(new URL(config.REDIS_URL).hostname));
     const { redis, RedisClient } = require('../src/config/redis');
     const { userRateLimit } = require('../src/middlewares/rateLimiting.middleware');
     const id = randomUUID();
     const key = 'ratelimit:user:' + id;
     t.after(async () => {
          try { await redis.del(key); } finally { await RedisClient.closeConnection(); }
     });
     const limit = userRateLimit({ max: 5, windowMs: 60000 });
     const request = async () => {
          const headers = {};
          let outcome;
          await limit({ user: { id } }, { setHeader: (k, v) => { headers[k] = v; } },
               error => { outcome = { headers, error }; });
          assert.ok(outcome);
          return outcome;
     };
     const results = await Promise.all(Array.from({ length: 20 }, request));
     assert.equal(results.filter(r => !r.error).length, 5);
     assert.equal(await redis.zcard(key), 5);
     assert.ok(await redis.pttl(key) > 0);
     for (const row of results.filter(r => r.error)) {
          assert.equal(row.error.statusCode, 429);
          assert.ok(row.headers['Retry-After'] > 0);
     }
     await redis.del(key);
     assert.equal((await request()).headers['X-RateLimit-Remaining'], 4);
});

test('server errors open the breaker and only one recovery request is admitted', async () => {
     const { CircuitBreaker } = require('../src/services/proxy');
     const breaker = new CircuitBreaker('test', 2, 0);
     await breaker.execute(async () => ({ status: 503 }));
     await breaker.execute(async () => ({ status: 500 }));
     assert.equal(breaker.state, 'OPEN');
     let release;
     const recovery = breaker.execute(() => new Promise(resolve => { release = resolve; }));
     await assert.rejects(breaker.execute(assert.fail), /recovering/);
     release({ status: 200 });
     await recovery;
     assert.equal(breaker.state, 'CLOSED');
});
