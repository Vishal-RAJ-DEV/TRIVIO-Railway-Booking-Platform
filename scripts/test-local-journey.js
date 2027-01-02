// Run with the Docker dependencies up and the application ports free.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { randomBytes, randomUUID, createHmac } = require('node:crypto');
const { setTimeout: sleep } = require('node:timers/promises');
const root = resolve(__dirname, '..');
const ui = resolve(root, process.argv[2] || 'frontend');
const local = require('node:module').createRequire(resolve(root, 'user-service/package.json'));
const { Client } = local('pg');
const { Kafka, logLevel } = local('kafkajs');
const { KAFKA_TOPICS } = require('../shared/constants/kafka-topics');
const { departureDates } = require('../admin-service/prisma/railway.data');
const run = 'trivio_' + randomBytes(8).toString('hex');
const id = randomUUID();
const email = id + '@example.invalid';
const password = randomUUID();
const key = 'rzp_test_' + run;
const secret = randomUUID();
const webhookSecret = randomUUID();
const { path: webhookPath, check } = require('./check-webhook');
const { createRelay } = require('./webhook-relay');
const relaySettings = { RAZORPAY_KEY_ID: key, RAZORPAY_WEBHOOK_SECRET: webhookSecret };
let relayUrl;
const config = {};
const cleanup = [];
const children = [];
const mail = [];
const db = {};
const runtime = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
     !/(_URL|_SECRET|_API_KEY|_BROKER|^VITE_)/i.test(name)));
const ports = [3000, 4000, 4001, 4002, 4003, 4005, 4006, 4007];
const sign = (value, token) => createHmac('sha256', token).update(value).digest('hex');

async function waitFor(label, check, timeout = 30000) {
     const end = Date.now() + timeout;
     while (Date.now() < end) {
          for (const child of children) {
               assert.ok(child.exitCode === null && !child.signalCode, child.service + ' exited, check logs');
          }
          const result = await check();
          if (result) return result;
          await sleep(500);
     }
     throw new Error('Timed out waiting for ' + label);
}

async function database(service) {
     const folder = service + '-service';
     const url = new URL(config[folder].DATABASE_URL);
     const name = run + '_' + service;
     assert.match(name, /^trivio_[a-f0-9]{16}_(user|booking|payment)$/);
     const admin = new Client({ connectionString: url.href });
     await admin.connect();
     cleanup.push(() => admin.end());
     await admin.query('CREATE DATABASE "' + name + '"');
     cleanup.push(() => admin.query('DROP DATABASE "' + name + '" WITH (FORCE)'));
     url.pathname = '/' + name;
     config[folder].DATABASE_URL = url.href;
     const client = new Client({ connectionString: url.href });
     await client.connect();
     cleanup.push(() => client.end());
     const migrations = resolve(root, folder, 'prisma/migrations');
     for (const dir of fs.readdirSync(migrations, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort()) {
          await client.query(fs.readFileSync(resolve(migrations, dir, 'migration.sql'), 'utf8'));
     }
     db[service] = client;
}

async function topics() {
     const admin = new Kafka({ clientId: run, brokers: ['localhost:9093'], logLevel: logLevel.ERROR }).admin();
     await admin.connect();
     cleanup.push(() => admin.disconnect());
     const names = Object.values(KAFKA_TOPICS).map(topic => run + '.' + topic);
     assert.ok(!(await admin.listTopics()).some(name => names.includes(name)));
     assert.ok(await admin.createTopics({ waitForLeaders: true, topics: names.map(topic => ({
          topic, numPartitions: 1, replicationFactor: 1,
     })) }));
     cleanup.push(() => admin.deleteTopics({ topics: names }));
}

function start(folder) {
     const service = folder.split('-')[0];
     const frontend = folder === 'frontend';
     const fixture = ['booking', 'payment', 'notification', 'user'].includes(service);
     const cwd = frontend ? ui : resolve(root, folder);
     const entry = fixture ? resolve(__dirname, 'fixtures/local-service.js')
          : resolve(cwd, frontend ? 'node_modules/vite/bin/vite.js' : 'src/index.js');
     const fd = fs.openSync(resolve(root, 'logs', run + '-' + folder + '.log'), 'w');
     try {
          const child = fork(entry, frontend ? ['--strictPort'] : [], {
               cwd, windowsHide: true, stdio: ['ignore', fd, fd, 'ipc'],
               env: {
                    ...runtime, ...config[folder], NODE_ENV: 'development',
                    TEST_RUN: run, TEST_SERVICE: service, ES_RECREATE_INDICES: 'false',
                    BOOKING_SERVICE_URL: 'http://localhost:4005', PAYMENT_SERVICE_URL: 'http://localhost:4006',
                    PAYMENT_GATEWAY: 'razorpay', PAYMENT_RECONCILIATION: 'false',
                    RAZORPAY_KEY_ID: key, RAZORPAY_KEY_SECRET: secret, RAZORPAY_WEBHOOK_SECRET: webhookSecret,
                    SENDGRID_API_KEY: 'SG.' + 'x'.repeat(22) + '.' + 'x'.repeat(43), MAIL_SEND: 'trivio@example.invalid',
               },
          });
          child.service = folder;
          children.push(child);
          child.on('message', msg => {
               if (msg.kind === 'mail') mail.push(msg.subject);
          });
          cleanup.push(async () => {
               if (child.exitCode !== null || child.signalCode) return;
               const stopped = once(child, 'exit');
               child.kill();
               await stopped;
          });
     } finally {
          fs.closeSync(fd);
     }
}

async function webhook(event, entity) {
     const type = event.split('.')[0];
     const body = JSON.stringify({ event, payload: { [type]: { entity } } });
     const signature = sign(body, webhookSecret);
     for (let delivery = 0; delivery < 2; delivery++) {
          const response = await fetch(relayUrl, {
               redirect: 'error', signal: AbortSignal.timeout(10000),
               method: 'POST', body, headers: { 'content-type': 'application/json', 'x-razorpay-signature': signature },
          });
          assert.equal(response.status, 200, event);
     }
}

async function verifyOutcome(order, success) {
     const status = success ? 'captured' : 'failed';
     await webhook('payment.' + status, {
          id: 'pay_' + order.order_id, ...order, status, error_description: success ? undefined : 'Local decline',
     });
     await waitFor('one payment publication', async () => {
          const events = await db.payment.query(`SELECT a.id FROM payment_audit_logs a
               JOIN payment_orders p ON p.id=a."paymentOrderId" WHERE p."gatewayOrderId"=$1 AND a.action='EVENT_SENT'`, [order.order_id]);
          assert.ok(events.rowCount <= 1);
          return events.rowCount === 1;
     });
}

async function refund(order) {
     const row = await waitFor('refund request', async () => (await db.payment.query(`
          SELECT r."gatewayRefundId", r.amount FROM refunds r JOIN payment_orders p ON p.id=r."paymentOrderId"
          WHERE p."gatewayOrderId"=$1 AND r."gatewayRefundId" IS NOT NULL`, [order.order_id])).rows[0]);
     assert.equal(Math.round(Number(row.amount) * 100), order.amount);
     await webhook('refund.processed', {
          id: row.gatewayRefundId, payment_id: 'pay_' + order.order_id, status: 'processed', amount: order.amount,
     });
}

async function inventory(bookingId, release = false) {
     const rows = await db.booking.query(`SELECT b.id AS "bookingId", b."scheduleId", b."userId", b."fromSeq", b."toSeq", b.status, s."seatId"
          FROM bookings b JOIN booking_seats s ON s."bookingId"=b.id WHERE b."userId"=$1`, [id]);
     const headers = { 'x-internal-service-key': config['booking-service'].INTERNAL_SERVICE_KEY, 'content-type': 'application/json' };
     const base = 'http://localhost:4007';
     if (release) {
          for (const row of rows.rows) {
               if (!['CONFIRMED', 'PENDING', 'PAYMENT_PENDING'].includes(row.status)) continue;
               const action = row.status === 'CONFIRMED' ? 'cancel-booking' : 'unlock';
               const response = await fetch(base + '/seats/' + action, {
                    method: 'POST', headers, body: JSON.stringify({ ...row, seatIds: [row.seatId] }),
               });
               assert.ok(response.ok, 'Cleanup failed for test seat');
          }
          return;
     }
     const row = rows.rows.find(r => r.bookingId === bookingId);
     assert.ok(row);
     await waitFor('released seat', async () => {
          const query = new URLSearchParams({ fromSeq: row.fromSeq, toSeq: row.toSeq });
          const res = await fetch(base + '/schedules/' + row.scheduleId + '/seats?' + query, { headers });
          assert.ok(res.ok);
          return (await res.json()).data.seats.some(s => s.seatId === row.seatId && s.status === 'AVAILABLE');
     });
}

async function main() {
     const { runJourney } = await import(pathToFileURL(resolve(ui, 'test/checkout-browser.mjs')).href);
     const errors = require('./check-env').check(folder => {
          const env = local('dotenv').parse(fs.readFileSync(resolve(root, folder, '.env')));
          for (const [key, value] of Object.entries(env)) {
               if (value && /^(DATABASE|REDIS|ELASTICSEARCH|.*_SERVICE)_URL$/.test(key)) {
                    assert.ok(['localhost', '127.0.0.1'].includes(new URL(value).hostname), folder + '/' + key);
               }
          }
          assert.ok(!env.NODE_ENV || env.NODE_ENV === 'development', folder + ' must use development mode');
          config[folder] = env;
          return env;
     });
     assert.deepEqual(errors, []);
     for (const port of ports) {
          const probe = require('node:net').createServer();
          probe.listen(port);
          await once(probe, 'listening');
          probe.close();
     }
     console.log('Preparing', run);
     fs.mkdirSync(resolve(root, 'logs'), { recursive: true });
     for (const service of ['user', 'booking', 'payment']) await database(service);
     await db.user.query(`INSERT INTO "User" (id,"firstName","lastName",email,password,"emailVerified","updatedAt")
          VALUES ($1,'Local','Traveler',$2,$3,true,NOW())`, [id, email, await local('bcrypt').hash(password, 10)]);
     await topics();
     // Keep session data, gateway limits and seat locks independent of other local runs.
     for (const folder of ['booking-service', 'user-service', 'api-gateway']) {
          const url = new URL(config[folder].REDIS_URL);
          url.searchParams.set('keyPrefix', run + ':');
          config[folder].REDIS_URL = url.href;
     }
     cleanup.push(async () => {
          const Redis = local('ioredis');
          const urls = new Set(['user-service', 'booking-service'].map(folder => config[folder].REDIS_URL));
          for (const url of urls) {
               const connection = new URL(url);
               connection.searchParams.delete('keyPrefix');
               const redis = new Redis(connection.href, { maxRetriesPerRequest: 1 });
               try {
                    for await (const keys of redis.scanStream({ match: run + ':*' })) {
                         if (keys.length) await redis.del(...keys);
                    }
               } finally { redis.disconnect(); }
          }
     });
     for (const folder of ['admin-service', 'inventory-service', 'search-service']) start(folder);
     cleanup.push(() => inventory(null, true));
     for (const folder of ['user-service', 'payment-service', 'booking-service', 'notification-service', 'api-gateway', 'frontend']) start(folder);
     await Promise.all(ports.map(port => waitFor('port ' + port, async () => {
          try {
               return (await fetch('http://localhost:' + port + (port === 3000 ? '/' : '/health'), { signal: AbortSignal.timeout(6000) })).ok;
          } catch { return false; }
     }, 180000)));
     const log = resolve(root, 'logs', run + '-notification-service.log');
     await waitFor('notification consumer', () => fs.readFileSync(log, 'utf8').includes('Service is ready to process notifications'));
     await check(relaySettings);
     const relay = createRelay(relaySettings);
     relay.listen(0, '127.0.0.1');
     await once(relay, 'listening');
     cleanup.push(() => new Promise(resolve => relay.close(resolve)));
     relayUrl = 'http://127.0.0.1:' + relay.address().port + webhookPath;
     const rejected = await fetch(relayUrl, {
          method: 'POST', body: '{}', headers: { 'content-type': 'application/json', 'x-razorpay-signature': sign('changed', webhookSecret) },
     });
     assert.equal(rejected.status, 403);
     for (const success of [true, false]) {
          await runJourney({
               success, email, password, key, date: departureDates()[5], verifyOutcome, refund, inventory,
               signature: order => sign(order + '|pay_' + order, secret),
          });
     }
     for (const prefix of ['Booking Confirmed', 'Booking Cancelled', 'Booking Unsuccessful']) {
          await waitFor(prefix, () => mail.some(subject => subject.startsWith(prefix)));
          assert.equal(mail.filter(subject => subject.startsWith(prefix)).length, 1);
     }
     const outcomes = await db.payment.query("SELECT action FROM payment_audit_logs WHERE action='EVENT_SENT'");
     assert.equal(outcomes.rowCount, 2, 'Expected one event per payment');
     const refunds = await db.payment.query('SELECT status FROM refunds');
     assert.deepEqual(refunds.rows, [{ status: 'COMPLETED' }]);
     console.log('All journeys and email checks passed');
}

function fail(error) {
     process.exitCode = 1;
     console.error(error.stack);
}
main().catch(fail).finally(async () => {
     while (cleanup.length) {
          try { await cleanup.pop()(); } catch (error) { fail(error); }
     }
     if (!process.exitCode) console.log('Test resources removed');
});
