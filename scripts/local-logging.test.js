const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { randomUUID } = require('node:crypto');
const { gunzipSync } = require('node:zlib');
const { rollingLog } = require('../shared/utils/rollingLog');
const { withRequestId, requestId } = require('../shared/utils/requestLog');
const { traceDatabase, sendEvent, attachRequestId, outbound } = require('../shared/utils/trace');
const { withDLQ } = require('../shared/utils/dlqHandler');
const { parse, format, reader } = require('./monitor-local');

function fixture(t) {
     const dir = fs.mkdtempSync(join(tmpdir(), 'trivio-logs-'));
     t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
     return join(dir, 'booking-service.log');
}

test('active and four compressed logs stay bounded, old files expire without deleting other files', t => {
     const file = fixture(t);
     const log = rollingLog(file, 64);
     t.after(log.close);
     const entry = i => String(i).repeat(60) + '\n';
     for (let i = 0; i < 9; i++) log.append(entry(i));
     assert.equal(fs.readFileSync(file, 'utf8'), entry(8));
     for (let i = 1; i <= 4; i++) {
          assert.equal(gunzipSync(fs.readFileSync(file + '.' + i + '.gz')).toString(), entry(8 - i));
     }
     assert.equal(fs.existsSync(file + '.5.gz'), false);
     const old = new Date(Date.now() - 8 * 86400000);
     fs.writeFileSync(file + '.unrelated', 'keep');
     for (const name of [file, file + '.3.gz', file + '.unrelated']) fs.utimesSync(name, old, old);
     log.prune();
     assert.ok(!fs.existsSync(file) && !fs.existsSync(file + '.3.gz'));
     assert.ok(fs.existsSync(file + '.unrelated'));
     log.append('sensitive'.repeat(15));
     assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /sensitive/);
});

test('live reader handles delayed startup, split Unicode, rotation and restart', t => {
     const file = fixture(t);
     const log = rollingLog(file, 64);
     const watch = reader(file, 0);
     t.after(() => { watch.close(); log.close(); });
     assert.deepEqual(watch.read(), []);
     const bytes = Buffer.from('🚆\n');
     log.append(bytes.subarray(0, 2));
     assert.deepEqual(watch.read(), []);
     log.append(bytes.subarray(2));
     assert.deepEqual(watch.read(), ['🚆']);
     log.append('x'.repeat(55) + '\n');
     log.append('next\n');
     assert.deepEqual(watch.read(), ['x'.repeat(55), 'next']);
     assert.deepEqual(watch.read(), []);
     fs.writeFileSync(file, 'ok\n');
     assert.deepEqual(watch.read(), ['ok']);
});

test('monitor highlights status, latency and event types and filters by ID and failure', () => {
     const id = randomUUID();
     const options = { slowMs: 500, requestId: id };
     const row = data => parse('api-gateway', JSON.stringify({ time: Date.now(), requestId: id,
          text: '[date] [info] [gateway]: ' + JSON.stringify(data) }));
     const normal = row({ route: 'GET /trains', status: 200, ms: 20 });
     assert.match(format(normal, options), /^\x1b\[32m/);
     assert.equal(format(normal, { ...options, errorsOnly: true }), undefined);
     assert.equal(format(normal, { ...options, requestId: 'other' }), undefined);
     assert.match(format(row({ route: 'POST /login', status: 401, ms: 500 }), options), /^\x1b\[31m/);
     assert.match(format({ ...normal, ms: 500 }, options), /^\x1b\[33m.*SLOW/);
     assert.match(format(row({ kind: 'kafka', operation: 'Publish booking' }), options), /^\x1b\[34m/);
     assert.match(format(row({ kind: 'database', operation: 'train.findMany' }), options), /^\x1b\[35m/);
     assert.match(format(parse('frontend', 'test', true), { errorsOnly: true, noColor: true }), /ERROR test/);
});

test('parallel traces propagate through internal HTTP, Kafka and database without logging payloads', async t => {
     const original = process.env.TRIVIO_LOCAL_SERVICE;
     process.env.TRIVIO_LOCAL_SERVICE = 'booking-service';
     t.after(() => {
          if (original === undefined) delete process.env.TRIVIO_LOCAL_SERVICE;
          else process.env.TRIVIO_LOCAL_SERVICE = original;
     });
     const output = [];
     t.mock.method(console, 'log', text => output.push(JSON.parse(text)));
     const client = traceDatabase({ $extends: options => options.query });
     let intercept;
     attachRequestId({ interceptors: { request: { use(fn) { intercept = fn; } }, response: { use() {} } } }, 'user-service');
     const ids = [randomUUID(), randomUUID()];
     await Promise.all(ids.map(id => withRequestId(id, async () => {
          const config = intercept({ headers: {} });
          assert.equal(config.headers['x-request-id'], id);
          await outbound('inventory-service', 'get', async () => ({ status: 200 }));
          const batch = await sendEvent({ send: async value => value }, {
               topic: 'booking.created', messages: [{ value: '{"private":"never-log"}', headers: { keep: 'yes' } }],
          });
          const message = batch.messages[0];
          assert.equal(message.headers.keep, 'yes');
          assert.equal(message.headers['x-request-id'], id);
          message.headers['x-request-id'] = Buffer.from(id);
          const consume = withDLQ({}, 'dead', {}, async () => {
               assert.equal(requestId(), id);
               await client.$allOperations({ model: 'Booking', operation: 'findMany',
                    args: ['never-log'], query: async args => args });
          });
          await withRequestId(randomUUID(), () => consume({ topic: batch.topic, message }));
          assert.equal(requestId(), id);
     })));
     for (const id of ids) {
          assert.deepEqual(output.filter(row => row.requestId === id).map(row => row.kind),
               ['outbound', 'kafka', 'database', 'kafka']);
     }
     assert.doesNotMatch(JSON.stringify(output), /never-log/);
     assert.equal(requestId(), undefined);
});

test('default threshold rotates before crossing ten MiB and tails the new stream', t => {
     const file = fixture(t);
     const log = rollingLog(file);
     const entry = 'a'.repeat(1023) + '\n';
     log.append(entry.repeat(10240));
     assert.equal(fs.statSync(file).size, 10 * 1024 * 1024);
     const watch = reader(file, 2);
     t.after(() => { watch.close(); log.close(); });
     assert.deepEqual(watch.read(), [entry.trim(), entry.trim()]);
     log.append('rotated\n');
     assert.deepEqual(watch.read(), ['rotated']);
     assert.equal(gunzipSync(fs.readFileSync(file + '.1.gz')).length, 10 * 1024 * 1024);
});
