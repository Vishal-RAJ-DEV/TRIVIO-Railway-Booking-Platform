// Read-only local demo checks, plus an ignored synthetic webhook event.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { parseEnv } = require('node:util');
const { request } = require('node:https');
const { createHmac } = require('node:crypto');
const { departureDates } = require('../admin-service/prisma/railway.data');

const dir = resolve(__dirname, '../tmp/deploy-demo');
const ca = readFileSync(resolve(dir, 'tls/fullchain.pem'));
const env = parseEnv(readFileSync(resolve(dir, '.env'), 'utf8'));
const origin = 'https://localhost:8443';

function call(path, body, signature) {
     const headers = { Origin: origin };
     if (body) headers['Content-Type'] = 'application/json';
     if (signature) headers['X-Razorpay-Signature'] = signature;
     return new Promise((accept, reject) => {
          const req = request(origin + path, {
               family: 4, ca, method: body ? 'POST' : 'GET', headers, signal: AbortSignal.timeout(45000),
          }, res => {
               const chunks = [];
               res.on('data', chunk => chunks.push(chunk));
               res.on('error', reject);
               res.on('end', () => accept({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString() }));
          });
          req.on('error', reject);
          req.end(body);
     });
}

async function smoke() {
     assert.equal((await call('/health')).status, 200);
     const index = await call('/');
     assert.equal(index.status, 200);
     assert.equal(index.headers['cross-origin-opener-policy'], 'same-origin-allow-popups');
     assert.equal((await call('/bookings/demo/ticket')).text, index.text);
     const asset = index.text.match(/src="(\/assets\/[^"]+\.js)"/);
     assert.ok(asset);
     assert.match((await call(asset[1])).headers['content-type'], /javascript/);
     assert.equal((await call('/assets/not-found.js')).status, 404);
     const profile = await call('/api/users/user/profile');
     assert.equal(profile.status, 401);
     assert.equal(profile.headers['access-control-allow-origin'], origin);
     console.log('TLS, assets, deep links, unauthenticated profile and origin checks passed');

     const path = '/api/payments/webhooks/razorpay';
     const body = '{ "event": "trivio.probe", "payload": {} }\n';
     const signature = createHmac('sha256', env.RAZORPAY_WEBHOOK_SECRET).update(body).digest('hex');
     const valid = await call(path, body, signature);
     assert.equal(valid.status, 200);
     assert.equal(JSON.parse(valid.text).status, 'ignored');
     assert.equal((await call(path, body.trim(), signature)).status, 400);
     assert.equal((await call(path, body)).status, 400);
     console.log('Raw signed, altered and unsigned local webhook checks passed');

     const suggestions = await call('/api/search/autocomplete?q=del');
     assert.equal(suggestions.status, 200);
     assert.ok(Array.isArray(JSON.parse(suggestions.text).data));
     if (process.argv.includes('--seeded')) {
          const date = departureDates()[0];
          const result = await call('/api/search/trains?from=NDLS&to=MMCT&date=' + date);
          assert.equal(result.status, 200);
          const train = JSON.parse(result.text).data.trains.find(row => row.trainNumber === '12952');
          assert.ok(train?.schedule?.scheduleId, 'Expected seeded 12952 departure on ' + date);
          const id = train.schedule.scheduleId;
          const availability = await call('/api/inventory/schedules/' + id + '/availability');
          assert.equal(availability.status, 200);
          assert.equal(JSON.parse(availability.text).data.totalSeats, 72);
          const departures = await call('/api/search/departures?from=NDLS&to=MMCT&date=' + date);
          assert.equal(departures.status, 200);
          const trip = JSON.parse(departures.text).data.trains.find(row => row.schedule.scheduleId === id);
          assert.ok(trip?.minFare > 0, 'Missing fare for 12952');
          assert.equal(trip.dayChange, 1);
          console.log('Seeded train 12952, overnight journey, positive fare and 72 seats verified for ' + date);
     }
     console.log('Search passed');
}

smoke().catch(error => {
     console.error(error.message);
     process.exitCode = 1;
});
