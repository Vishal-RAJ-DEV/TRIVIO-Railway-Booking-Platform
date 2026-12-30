const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { OAuth2Client } = require('google-auth-library');
require('dotenv').config();

test('Google sign-in, account linking and session recovery with local PostgreSQL and Redis', async t => {
     const { config } = require('../src/config');
     assert.equal(config.NODE_ENV, 'development');
     for (const address of [config.DATABASE_URL, config.REDIS_URL]) {
          assert.ok(['localhost', '127.0.0.1'].includes(new URL(address).hostname));
     }
     assert.equal(new URL(config.DATABASE_URL).pathname, '/user_service_database');
     const prisma = require('../src/config/prisma');
     const { redis } = require('../src/config/redis');
     const auth = require('../src/services/auth.service');
     const device = randomUUID();
     const email = randomUUID() + '@example.invalid';
     const existing = randomUUID() + '@example.invalid';
     const emails = [email, existing];
     t.after(async () => {
          try {
               const users = await prisma.user.findMany({ where: { email: { in: emails } } });
               for (const user of users) {
                    await redis.del('refresh:' + user.id + ':' + device, 'user:' + user.id);
                    await prisma.user.delete({ where: { id: user.id } });
               }
          } finally {
               redis.disconnect();
               await prisma.$disconnect();
          }
     });

     // Mock only the external identity provider, never the application's session logic.
     let claims;
     const verify = t.mock.method(OAuth2Client.prototype, 'verifyIdToken', async () => {
          if (!claims) throw new Error('Invalid credential');
          return { getPayload: () => claims };
     });
     const login = () => auth.verifyGoogleIdToken('fixture', device);
     await assert.rejects(login(), { code: 'GOOGLE_TOKEN_INVALID' });
     assert.deepEqual(verify.mock.calls[0].arguments[0], { idToken: 'fixture', audience: config.GOOGLE_CLIENT_ID });
     claims = { sub: randomUUID(), email, email_verified: false, name: 'Test Passenger' };
     await assert.rejects(login(), { code: 'GOOGLE_EMAIL_NOT_VERIFIED' });
     claims.email_verified = true;
     const first = await login();
     const again = await login();
     const user = first.loggedInUser;
     assert.equal(user.email, email);
     assert.equal(again.loggedInUser.id, user.id);
     assert.ok(!('password' in user) && !('AuthProviders' in user));
     assert.equal(await prisma.authProvider.count({ where: { userId: user.id } }), 1);
     const rotated = await auth.rotateRefreshToken(again.refreshToken, device);
     assert.equal(await auth.revokeRefreshToken(rotated.newRefreshToken, device), true);
     assert.equal(await auth.revokeRefreshToken(rotated.newRefreshToken, device), false);

     const local = await prisma.user.create({
          data: { firstName: 'Existing', lastName: 'User', email: existing, emailVerified: true },
     });
     claims = { ...claims, sub: randomUUID(), email: existing };
     await assert.rejects(login(), { code: 'GOOGLE_LINK_REQUIRES_VERIFICATION' });
     claims.hd = 'example.invalid';
     assert.equal((await login()).loggedInUser.id, local.id);
     claims.sub = randomUUID();
     await assert.rejects(login(), { code: 'GOOGLE_ACCOUNT_ALREADY_LINKED' });
});
