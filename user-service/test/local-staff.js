const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const bcrypt = require('bcrypt');
const { readFileSync } = require('node:fs');
const dotenv = require('dotenv');
dotenv.config();

// Only temporary local accounts. No real schedule, booking or financial writes.
test('staff permissions, protected accounts, suspension, audit and service boundaries', async t => {
     const { config } = require('../src/config');
     assert.equal(config.NODE_ENV, 'development');
     for (const url of [config.DATABASE_URL, config.REDIS_URL]) {
          assert.ok(['localhost', '127.0.0.1'].includes(new URL(url).hostname));
     }
     assert.equal(new URL(config.DATABASE_URL).pathname, '/user_service_database');
     const prisma = require('../src/config/prisma');
     const { redis } = require('../src/config/redis');
     const password = randomUUID();
     const hash = await bcrypt.hash(password, 10);
     const ids = [];
     const reason = 'Local staff test ' + randomUUID();
     t.after(async () => {
          try {
               for (const id of ids) {
                    await redis.del('user:' + id, 'sessions:' + id);
                    await prisma.user.deleteMany({ where: { id } });
               }
          } finally {
               redis.disconnect();
               await prisma.$disconnect();
          }
     });

     async function create(role) {
          const id = randomUUID();
          ids.push(id);
          const email = id + '@example.invalid';
          await prisma.user.create({ data: {
               id, email, password: hash, emailVerified: true, firstName: 'Local', lastName: 'Fixture',
               access: { create: { role } },
          } });
          let cookie = '';
          const request = async (route, expected = 200, body, method = body ? 'POST' : 'GET') => {
               const response = await fetch('http://localhost:3000/api/' + route, {
                    method, body: JSON.stringify(body), signal: AbortSignal.timeout(25000),
                    headers: { cookie, Origin: 'http://localhost:3000', 'Content-Type': 'application/json' },
               });
               assert.equal(response.status, expected, role + ' ' + route + ' returned ' + response.status);
               if (response.headers.has('set-cookie')) {
                    cookie = response.headers.getSetCookie().map(v => v.split(';')[0]).join('; ');
               }
               return response.json();
          };
          const login = (status = 200) => request('users/auth/login', status, { email, password });
          await login();
          return { id, email, login, request };
     }

     const admin = await create('ADMINISTRATOR');
     const support = await create('SUPPORT');
     const ops = await create('OPERATIONS');
     const finance = await create('FINANCE');
     const target = await create('PASSENGER');
     const path = 'admins/users/' + target.id;
     await target.request('admins/access', 403);
     await target.request('admins/users', 403);
     assert.equal((await support.request('admins/access')).role, 'SUPPORT');
     const user = (await support.request(path)).data;
     assert.ok(user.email.includes('***') && user.email !== target.email);
     assert.ok(!('password' in user));
     const connectionString = dotenv.parse(readFileSync('../booking-service/.env')).DATABASE_URL;
     assert.ok(['localhost', '127.0.0.1'].includes(new URL(connectionString).hostname));
     const client = new (require('pg').Client)({ connectionString });
     await client.connect();
     const bookingId = randomUUID();
     const bookingPath = 'admins/bookings/' + bookingId;
     try {
          await client.query(`INSERT INTO bookings
               (id, "userId", "scheduleId", "trainId", "trainNumber", "trainName", "departureDate",
                status, "seatCount", "idempotencyKey", "updatedAt")
               VALUES ($1, $2, $3, $4, 'TEST', 'Local fixture', CURRENT_DATE, 'EXPIRED', 1, $1, NOW())`,
               [bookingId, target.id, randomUUID(), randomUUID()]);
          const results = await support.request('admins/bookings?userId=' + target.id);
          assert.equal(results.data.items[0].id, bookingId);
          const { pnr } = results.data.items[0];
          assert.match(pnr, /^\d{10}$/);
          assert.equal((await target.request('bookings/pnr/' + pnr)).data.id, bookingId);
          await support.request('bookings/pnr/' + pnr, 404);
          await target.request('bookings/pnr/invalid', 400);
          assert.deepEqual((await target.request('bookings/standby')).data, []);
          await target.request('bookings/standby', 400, { travelClass: 'UNKNOWN' });
          await ops.request(bookingPath + '/notes', 403, { reason });
          await support.request(bookingPath + '/notes', 200, { reason });
          const detail = (await support.request(bookingPath)).data;
          assert.equal(detail.notes.length, 1);
          assert.equal(detail.notes[0].reason, reason);
          assert.equal(detail.notes[0].actorId, support.id);
          assert.ok(!('passengers' in detail));
     } finally {
          try { await client.query('DELETE FROM bookings WHERE id = $1 AND "userId" = $2', [bookingId, target.id]); }
          finally { await client.end(); }
     }
     await support.request('admins/audit', 403);
     await support.request('admins/payments', 403);
     await support.request(path + '/suspend', 403, { reason });
     await ops.request('admins/users', 403);
     const schedules = (await ops.request('admins/schedules/schedule')).data;
     assert.ok(schedules.length > 0);
     const preview = (await ops.request('admins/schedules/' + schedules[0].id + '/impact')).data;
     assert.ok(Array.isArray(preview.impact));
     await finance.request('admins/trains/train', 403);
     await finance.request('admins/summary');
     await ops.request('admins/schedules/schedule/' + randomUUID(), 409, { affected: -1, reason }, 'PUT');
     await ops.request('admins/stations/station', 400, { reason });
     await support.request('admins/bookings/' + randomUUID() + '/notes', 404, { reason });
     await finance.request('admins/payments?refunds=true');
     await finance.request('admins/refunds/' + randomUUID() + '/retry', 404, { reason });
     await admin.request(path + '/suspend', 400, { reason: '' });
     await admin.request('admins/users/' + admin.id + '/role', 403, { role: 'PASSENGER', reason });
     await admin.request(path + '/suspend', 200, { reason });
     await target.request('users/user/profile', 401);
     await target.request('users/auth/refresh', 401, {});
     await target.login(403);
     await admin.request(path + '/restore', 200, { reason });
     await target.login();
     await admin.request(path + '/role', 200, { reason, role: 'SUPPORT' });
     await target.request('admins/access', 401);
     await target.login();
     assert.equal((await target.request('admins/access')).role, 'SUPPORT');
     await admin.request(path + '/revoke', 200, { reason });
     await target.request('admins/access', 401);
     const audit = (await admin.request('admins/audit?search=' + target.id)).data.items;
     for (const outcome of ['SUCCEEDED', 'FAILED', 'DENIED']) {
          assert.ok(audit.some(row => row.outcome === outcome), outcome);
     }
     const configured = dotenv.parse(readFileSync('../api-gateway/.env')).ADMIN_USER_IDS?.split(',')[0];
     if (configured) assert.equal((await admin.request('admins/users/' + configured)).data.protectedAccount, true);
     for (const [port, route] of [[4001, 'staff/users'], [4003, 'trains/train'], [4005, 'staff/bookings'], [4005, 'bookings'], [4006, 'staff/payments']]) {
          const res = await fetch('http://localhost:' + port + '/' + route, { headers: { 'x-user-id': admin.id } });
          assert.ok([401, 403].includes(res.status));
     }
});
