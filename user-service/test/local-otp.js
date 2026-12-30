const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
require('dotenv').config();

test('registration rejects wrong and reused OTPs and excludes the password hash', async t => {
     const { config } = require('../src/config');
     assert.equal(config.NODE_ENV, 'development');
     for (const address of [config.DATABASE_URL, config.REDIS_URL]) {
          assert.ok(['localhost', '127.0.0.1'].includes(new URL(address).hostname));
     }
     assert.equal(new URL(config.DATABASE_URL).pathname, '/user_service_database');
     const prisma = require('../src/config/prisma');
     const { redis } = require('../src/config/redis');
     const notifications = require('../src/kafka/producer/notification.producer');
     const auth = require('../src/services/auth.service');
     const email = randomUUID() + '@example.invalid';
     let code, session;
     t.after(async () => {
          try {
               await redis.del('otp:session:' + session, 'otp:rate:' + email, 'otp:attempts:' + email);
               await prisma.user.deleteMany({ where: { email } });
          } finally {
               redis.disconnect();
               await prisma.$disconnect();
          }
     });
     t.mock.method(notifications, 'sendOtpEmail', async (address, otp) => {
          assert.equal(address, email);
          code = otp;
     });
     const welcome = t.mock.method(notifications, 'sendWelcomeEmail', async () => {});
     session = (await auth.sendOTP('Test', 'Passenger', email, randomUUID())).otpSessionId;
     assert.match(code, /^\d{6}$/);
     const invalid = () => auth.verifyOTP('invalid', session);
     await assert.rejects(invalid, /Invalid or expired OTP/);
     const user = await auth.verifyOTP(code, session);
     assert.equal(user.emailVerified, true);
     assert.equal('password' in user, false);
     await assert.rejects(auth.verifyOTP(code, session), /Invalid or expired OTP/);
     assert.equal(welcome.mock.callCount(), 1);
});
