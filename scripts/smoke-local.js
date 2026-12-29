const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const userRequire = createRequire(path.resolve(__dirname, '../user-service/package.json'));
const bookingRequire = createRequire(path.resolve(__dirname, '../booking-service/package.json'));
const { parse } = userRequire('dotenv');
const { departureDates } = require('../admin-service/prisma/railway.data');

const environment = service => parse(readFileSync(path.join(__dirname, '..', service, '.env')));
const users = environment('user-service');
const booking = environment('booking-service');
const assertLocal = url => assert.ok(['localhost', '127.0.0.1'].includes(new URL(url).hostname));
const api = 'http://localhost:3000/api';

const check = async () => {
     assert.equal(users.NODE_ENV, 'development');
     assert.equal(booking.NODE_ENV, 'development');
     assertLocal(users.DATABASE_URL);
     assert.equal(new URL(users.DATABASE_URL).pathname, '/user_service_database');
     Object.assign(process.env, booking);
     const { config } = bookingRequire('./src/config');
     assertLocal(config.INVENTORY_SERVICE_URL);
     const { inventoryClient } = bookingRequire('./src/services/inventoryClient');

     for (const port of [4000, 4001, 4002, 4003, 4005, 4006, 4007]) {
          const res = await fetch('http://localhost:' + port + '/health', { signal: AbortSignal.timeout(10000) });
          assert.equal(res.status, 200, 'Health check on ' + port);
     }
     console.log('All seven HTTP services healthy');
     let cookie = '';
     const request = async (route, body, expected = 200) => {
          const res = await fetch(api + route, {
               method: body ? 'POST' : 'GET',
               headers: { cookie, 'Content-Type': 'application/json' },
               body: body ? JSON.stringify(body) : undefined,
               signal: AbortSignal.timeout(15000),
          });
          assert.equal(res.status, expected, route + ' returned ' + res.status);
          if (res.headers.has('set-cookie')) {
               cookie = res.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
          }
          return (await res.json()).data;
     };

     await request('/users/user/profile', null, 401);
     const date = departureDates()[0];
     const results = await request('/search/trains?from=NDLS&to=MMCT&date=' + date);
     const train = results.trains.find(row => row.trainNumber === '12952');
     assert.ok(train?.schedule?.scheduleId, 'Seed a future 12952 departure first');
     const id = train.schedule.scheduleId;
     const inventory = await request('/inventory/schedules/' + id + '/availability');
     assert.equal(inventory.totalSeats, 72);
     console.log('Vite proxy, gateway, train search and availability passed for ' + date);

     // Disposable local user. No OTP, external mail, payment order or real booking.
     const userId = randomUUID();
     const email = userId + '@example.invalid';
     const password = randomUUID();
     const hash = await userRequire('bcrypt').hash(password, 12);
     const db = new (userRequire('pg').Client)({ connectionString: users.DATABASE_URL });
     await db.connect();
     try {
          await db.query('INSERT INTO "User" (id, "firstName", "lastName", email, password, "emailVerified", "updatedAt") VALUES ($1,$2,$3,$4,$5,true,NOW())',
               [userId, 'Local', 'Tester', email, hash]);
          await request('/users/auth/login', { email, password });
          assert.equal((await request('/users/user/profile')).user.id, userId);
          await request('/admins/access', null, 403);
          assert.equal((await request('/bookings/bookings')).bookings.length, 0);
          console.log('Login, profile, admin denial and booking history passed');

          const seats = async (from, to) => (await request('/inventory/schedules/' + id + '/seats?fromSeq=' + from + '&toSeq=' + to)).seats;
          const seat = (await seats(1, 8)).find(row => row.status === 'AVAILABLE');
          assert.ok(seat, 'Need one unused seat');
          const state = async (from, to) => (await seats(from, to)).find(row => row.seatId === seat.seatId).segmentStatus;
          await inventoryClient.holdSeats(id, [seat.seatId], userId, 120, 1, 3);
          try {
               assert.equal(await state(2, 4), 'UNAVAILABLE');
               assert.equal(await state(3, 5), 'AVAILABLE');
          } finally {
               await inventoryClient.releaseSeats(id, [seat.seatId], userId, 1, 3);
          }
          assert.equal(await state(1, 3), 'AVAILABLE');
          console.log('Segment hold, overlap, adjacent reuse and release passed');
     } finally {
          try {
               if (cookie) await request('/users/auth/logout', {});
          } finally {
               try {
                    await db.query('DELETE FROM "User" WHERE id=$1 AND email=$2', [userId, email]);
               } finally {
                    await db.end();
               }
          }
     }
     console.log('Temporary user removed');
};

check().catch(error => {
     console.error(error.message, error.cause?.message || '', error.response?.data?.message || '');
     process.exitCode = 1;
});
