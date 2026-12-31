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

     // Cold starts can take longer than a fixed delay, especially after Kafka rebalances.
     const deadline = Date.now() + 180000;
     await Promise.all([3000, 4000, 4001, 4002, 4003, 4005, 4006, 4007].map(async port => {
          const endpoint = port === 3000 ? '/' : '/health';
          while (Date.now() < deadline) {
               try {
                    const res = await fetch('http://localhost:' + port + endpoint, { signal: AbortSignal.timeout(10000) });
                    await res.body?.cancel();
                    if (res.ok) return;
               } catch {
                    // Retry until the service accepts requests or the deadline expires.
               }
               await new Promise(resolve => setTimeout(resolve, 2000));
          }
          throw new Error('Local service did not become ready on port ' + port);
     }));
     console.log('All seven HTTP services healthy');
     let cookie = '';
     const request = async (route, body, expected = 200) => {
          const res = await fetch(api + route, {
               method: body ? 'POST' : 'GET',
               headers: { cookie, Origin: new URL(api).origin, 'Content-Type': 'application/json' },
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
     const changePath = '/bookings/bookings/' + randomUUID() + '/passengers/' + randomUUID() + '/cancel';
     await request(changePath, {}, 401);
     // Browser requests must reach authentication, even when credentials are missing or invalid.
     await request('/users/auth/refresh', {}, 401);
     await request('/users/auth/google-auth', { idToken: 'invalid-test-credential' }, 401);
     const suggestions = await request('/search/autocomplete?q=del');
     assert.ok(Array.isArray(suggestions));
     assert.deepEqual(await request('/search/autocomplete?q=DEL'), suggestions);
     await request('/search/autocomplete?q=x', null, 400);
     const date = departureDates()[0];
     const results = await request('/search/trains?from=NDLS&to=MMCT&date=' + date);
     const train = results.trains.find(row => row.trainNumber === '12952');
     assert.ok(train?.schedule?.scheduleId, 'Seed a future 12952 departure first');
     const id = train.schedule.scheduleId;
     const departures = async (from, to, day = date) => {
          const result = await request('/search/departures?' + new URLSearchParams({ from, to, date: day }));
          assert.equal(result.days.length, 7);
          const match = result.trains.find(item => item.schedule.scheduleId === id);
          assert.ok(match);
          assert.ok(match.minFare > 0);
          return match;
     };
     const whole = await departures('NDLS', 'MMCT');
     assert.equal(whole.dayChange, 1);
     assert.equal(whole.duration, 940);
     const afterMidnight = await departures('RTM', 'MMCT', departureDates()[1]);
     assert.equal(afterMidnight.dayChange, 0);
     assert.equal(afterMidnight.schedule.departureDate, date);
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
          await request(changePath, {}, 404);
          console.log('Login, profile, admin denial, booking history and passenger cancellation access passed');

          const journeyPath = '/bookings/journeys/' + id;
          const verified = await request(journeyPath + '?from=' + train.from.stationId + '&to=' + train.to.stationId);
          assert.equal(verified.from.code, 'NDLS');
          assert.equal(verified.to.code, 'MMCT');
          assert.ok(Date.parse(verified.arrivalAt) > Date.parse(verified.boardingAt));
          await request(journeyPath + '?from=' + train.to.stationId + '&to=' + train.from.stationId, null, 400);
          await request(journeyPath, null, 400);
          console.log('Journey restoration, reversal and missing stops passed');

          const seats = async (from, to) => (await request('/inventory/schedules/' + id + '/seats?fromSeq=' + from + '&toSeq=' + to)).seats;
          const seat = (await seats(1, 8)).find(row => row.status === 'AVAILABLE');
          assert.ok(seat, 'Need one unused seat');
          const state = async (from, to) => (await seats(from, to)).find(row => row.seatId === seat.seatId).segmentStatus;
          const adjacent = await departures('NAD', 'RTM');
          await inventoryClient.holdSeats(id, [seat.seatId], userId, 120, 1, 3);
          try {
               assert.equal((await departures('NDLS', 'MMCT')).available, whole.available - 1);
               assert.equal((await departures('NAD', 'RTM')).available, adjacent.available);
               assert.equal(await state(2, 4), 'UNAVAILABLE');
               assert.equal(await state(3, 5), 'AVAILABLE');
          } finally {
               await inventoryClient.releaseSeats(id, [seat.seatId], userId, 1, 3);
          }
          assert.equal(await state(1, 3), 'AVAILABLE');
          if (process.env.TEST_CONTENTION === '1') {
               const clients = Array.from({ length: 12 }, () => randomUUID());
               const start = performance.now();
               const results = await Promise.allSettled(clients.map(client =>
                    inventoryClient.holdSeats(id, [seat.seatId], client, 120, 1, 3)));
               const winners = clients.filter((_, i) => results[i].status === 'fulfilled');
               try {
                    assert.equal(winners.length, 1);
                    assert.equal(await state(1, 3), 'UNAVAILABLE');
                    for (const row of results) {
                         if (row.status === 'rejected') assert.equal(row.reason.response?.status, 409);
                    }
               } finally {
                    for (const winner of winners) await inventoryClient.releaseSeats(id, [seat.seatId], winner, 1, 3);
               }
               assert.equal(await state(1, 3), 'AVAILABLE');
               console.log('12 concurrent local holds, 1 winner, 11 conflicts and release passed in ' +
                    Math.round(performance.now() - start) + 'ms');
          }
          const other = randomUUID();
          const holds = await Promise.allSettled([
               inventoryClient.holdSeats(id, [seat.seatId], userId, 120, 1, 3),
               inventoryClient.holdSeats(id, [seat.seatId], other, 120, 2, 4),
          ]);
          try {
               assert.equal(holds.filter(item => item.status === 'fulfilled').length, 1);
          } finally {
               if (holds[0].status === 'fulfilled') await inventoryClient.releaseSeats(id, [seat.seatId], userId, 1, 3);
               if (holds[1].status === 'fulfilled') await inventoryClient.releaseSeats(id, [seat.seatId], other, 2, 4);
          }
          await inventoryClient.holdSeats(id, [seat.seatId], userId, 120);
          try {
               await assert.rejects(inventoryClient.holdSeats(id, [seat.seatId], other, 120, 2, 4),
                    err => err.response?.status === 409);
          } finally {
               await inventoryClient.releaseSeats(id, [seat.seatId], userId);
          }
          assert.equal(await state(1, 8), 'AVAILABLE');
          console.log('Segment, concurrent overlap, whole-trip exclusion and release passed');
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
