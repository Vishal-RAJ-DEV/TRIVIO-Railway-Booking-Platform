const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { stationCache } = require('../api-gateway/src/services/stationCache');
const { withDLQ } = require('../shared/utils/dlqHandler');
const { requestLog, requestId, snapshot } = require('../shared/utils/requestLog');

const { requireProductionSecrets } = require('../shared/utils/productionSecrets');

test('production startup requires distinct access, refresh, internal and OTP credentials', () => {
     const env = { NODE_ENV: 'production', JWT_ACCESS_SECRET: 'first', JWT_REFRESH_SECRET: 'second',
          INTERNAL_SERVICE_KEY: 'third' };
     assert.doesNotThrow(() => requireProductionSecrets(env));
     assert.throws(() => requireProductionSecrets(env, ['OTP_HMAC_SECRET']), /OTP_HMAC_SECRET/);
     assert.throws(() => requireProductionSecrets({ ...env, INTERNAL_SERVICE_KEY: ' ' }), /INTERNAL_SERVICE_KEY/);
     assert.throws(() => requireProductionSecrets({ ...env, JWT_REFRESH_SECRET: 'first' }), /separate/);
});

const silent = { info() {}, warn() {}, error() {} };
const packet = { topic: 'local', partition: 0, message: { offset: '8', value: Buffer.from('{"id":1}') } };

test('retry transient failures in order with heartbeats', async t => {
     const handler = t.mock.fn(async () => {});
     handler.mock.mockImplementationOnce(async () => { throw new Error('unavailable'); });
     const heartbeat = t.mock.fn();
     const producer = { send: t.mock.fn() };
     await withDLQ(producer, 'dead', silent, handler)({ ...packet, heartbeat });
     assert.equal(handler.mock.callCount(), 2);
     assert.equal(heartbeat.mock.callCount(), 1);
     assert.equal(producer.send.mock.callCount(), 0);
});

test('failed handlers are parked once with source coordinates and no exception text', async t => {
     const send = t.mock.fn();
     const handler = t.mock.fn(async () => { throw new Error('private input'); });
     await withDLQ({ send }, 'dead', silent, handler)(packet);
     assert.equal(handler.mock.callCount(), 3);
     assert.equal(send.mock.callCount(), 1);
     const row = send.mock.calls[0].arguments[0].messages[0];
     assert.equal(row.headers['dlq-original-offset'], '8');
     assert.equal(row.headers['dlq-error'], 'HANDLER_FAILED');
     assert.deepEqual(row.value, packet.message.value);
});

test('an unavailable dead-letter producer never acknowledges malformed input', async () => {
     const consume = withDLQ({ send: async () => { throw new Error('offline'); } }, 'dead', silent, assert.fail);
     await assert.rejects(consume({ ...packet, message: { offset: '9', value: Buffer.from('{') } }), /offline/);
});

test('station suggestions share concurrent work and cache only public data for one minute', async t => {
     const cache = new Map();
     const stations = stationCache({
          get: key => cache.get(key),
          set: (key, value, mode, seconds) => {
               assert.equal(mode, 'EX');
               assert.equal(seconds, 60);
               cache.set(key, value);
          },
     });
     const fetch = t.mock.fn(async prefix => ({
          status: 200, data: { success: true, data: [prefix] }, headers: { 'set-cookie': 'private' },
     }));
     const rows = await Promise.all(['del', 'DEL', ' del '].map(prefix => stations.lookup(prefix, fetch)));
     assert.equal(fetch.mock.callCount(), 1);
     assert.deepEqual(rows[0].headers, {});
     assert.deepEqual(await stations.lookup('Del', fetch), rows[0]);
     assert.deepEqual(stations.stats(), { hits: 1, misses: 1, joined: 2, failures: 0 });
     assert.throws(() => stations.lookup(['del'], fetch), /station prefix/);
});

test('station cache errors and upstream failures are recoverable', async () => {
     const stations = stationCache({ get() { throw new Error('offline'); }, set() { throw new Error('offline'); } });
     await assert.rejects(stations.lookup('jp', async () => { throw new Error('upstream'); }), /upstream/);
     const row = await stations.lookup('jp', async () => ({ status: 200, data: { success: true, data: [] } }));
     assert.equal(row.status, 200);
     assert.equal(stations.stats().failures, 3);
});

test('request IDs are correlated without logging path values or query strings', async () => {
     const lines = [];
     const logger = { info: text => lines.push(JSON.parse(text)) };
     const response = () => Object.assign(new EventEmitter(), { setHeader() {}, statusCode: 429 });
     const req = { method: 'GET', headers: {}, originalUrl: '/example/private?q=secret', route: { path: '/example/:id' } };
     const gateway = response();
     const downstream = response();
     await requestLog(logger, true)(req, gateway, async () => {
          await Promise.resolve();
          assert.equal(requestId(), req.headers['x-request-id']);
          requestLog(logger)(req, downstream, () => downstream.emit('finish'));
          gateway.emit('finish');
     });
     assert.equal(lines.length, 2);
     assert.equal(lines[0].requestId, lines[1].requestId);
     assert.doesNotMatch(JSON.stringify(lines), /private|secret/);
     assert.equal(snapshot()[0].throttled, 1);
});
