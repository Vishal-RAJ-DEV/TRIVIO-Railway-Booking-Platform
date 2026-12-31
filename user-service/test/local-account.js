const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const bcrypt = require('bcrypt');
require('dotenv').config();

test('account ownership, session revocation and password recovery', async t => {
     const { config } = require('../src/config');
     assert.equal(config.NODE_ENV, 'development');
     for (const url of [config.DATABASE_URL, config.REDIS_URL]) {
          assert.ok(['localhost', '127.0.0.1'].includes(new URL(url).hostname));
     }
     assert.equal(new URL(config.DATABASE_URL).pathname, '/user_service_database');
     const prisma = require('../src/config/prisma');
     const { redis } = require('../src/config/redis');
     const notifications = require('../src/kafka/producer/notification.producer');
     const account = require('../src/services/account.service');
     const { verifyOtp } = require('../src/utils/otp');
     const password = randomUUID();
     const hash = await bcrypt.hash(password, 12);
     const users = [randomUUID(), randomUUID()].map(id => ({
          id, email: id + '@example.invalid', firstName: 'Local', lastName: 'Tester', password: hash, emailVerified: true,
     }));
     t.after(async () => {
          try {
               for (const { id, email } of users) {
                    await redis.del('sessions:' + id, 'user:' + id, 'otp:attempts:' + email, 'otp:rate:' + email);
                    await prisma.user.deleteMany({ where: { id } });
               }
          } finally {
               redis.disconnect();
               await prisma.$disconnect();
          }
     });
     await prisma.user.createMany({ data: users });

     function browser() {
          let cookie = '';
          return async (route, method = 'GET', body, expected = 200) => {
               const response = await fetch('http://localhost:3000/api/users/' + route, {
                    method, body: JSON.stringify(body), signal: AbortSignal.timeout(20000),
                    headers: { cookie, Origin: 'http://localhost:3000', 'Content-Type': 'application/json' },
               });
               assert.equal(response.status, expected, method + ' ' + route + ' returned ' + response.status);
               if (response.headers.has('set-cookie')) {
                    cookie = response.headers.getSetCookie().map(v => v.split(';')[0]).join('; ');
               }
               return (await response.json()).data;
          };
     }
     const [a, b, other] = [browser(), browser(), browser()];
     const email = users[0].email;
     await a('auth/login', 'POST', { email, password });
     await b('auth/login', 'POST', { email: users[1].email, password });
     await other('auth/login', 'POST', { email, password });
     await a('user/profile', 'PUT', { email: 'change@example.invalid' }, 400);
     await a('user/profile', 'PUT', { firstName: 'Updated', preferredBerth: 'LOWER', confirmationEmails: false, offerEmails: true });
     const { user } = await a('user/profile');
     assert.equal(user.firstName, 'Updated');
     assert.equal(user.confirmationEmails, false);
     assert.equal(user.offerEmails, true);
     assert.equal(user.preferredBerth, 'LOWER');
     assert.ok(!('password' in user));
     const person = { name: 'Sample', age: 30, gender: 'OTHER' };
     await a('user/passengers', 'POST', { ...person, age: 0 }, 400);
     const saved = await a('user/passengers', 'POST', person);
     const path = 'user/passengers/' + saved.id;
     assert.deepEqual(await b('user/passengers'), []);
     await b(path, 'PUT', person, 404);
     await b(path, 'DELETE', undefined, 404);
     await a(path, 'PUT', { ...person, name: 'Changed' });
     assert.equal((await a('user/passengers'))[0].name, 'Changed');
     await a(path, 'DELETE');
     const { sessions } = await a('user/security');
     assert.equal(sessions.length, 2);
     await a('user/sessions/' + sessions.find(s => !s.current).id, 'DELETE');
     await other('user/profile', 'GET', undefined, 401);
     await other('auth/refresh', 'POST', {}, 401);
     await a('auth/refresh', 'POST', {});
     const newPassword = randomUUID();
     await a('user/password', 'PUT', { currentPassword: password, password: newPassword });
     await a('auth/login', 'POST', { email, password: newPassword });

     let otp;
     t.mock.method(notifications, 'sendOtpEmail', async (_, code, ttl, purpose) => {
          assert.equal(purpose, 'reset');
          otp = code;
     });
     const session = await account.requestReset(email);
     assert.equal(await verifyOtp(otp, session), null);
     await assert.rejects(account.resetPassword(session, 'wrong', password));
     await account.resetPassword(session, otp, password);
     await assert.rejects(account.resetPassword(session, otp, newPassword));
     await a('user/profile', 'GET', undefined, 401);
     await a('auth/login', 'POST', { email, password });
     await b('user/profile');
});
