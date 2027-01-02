const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync, readFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { EventEmitter } = require('node:events');
const { serviceIssues, record, probe } = require('../deploy/monitor');

test('requires every container healthy and a successful one-time job', () => {
     const required = ['web', 'prepare'];
     const ok = 'web|running|healthy|0\r\nprepare|exited||0\r\n';
     assert.deepEqual(serviceIssues(required, ok), []);
     assert.deepEqual(serviceIssues(required, ok.replace('healthy', 'unhealthy')), ['service/web']);
     assert.deepEqual(serviceIssues(required, 'prepare|exited||1'), ['service/web', 'service/prepare']);
     assert.deepEqual(serviceIssues(required, ok + 'web|running|healthy|0'), ['service/web']);
});

test('records a recovery only once, including across log rotation', t => {
     const dir = mkdtempSync(join(tmpdir(), 'trivio-monitor-'));
     t.after(() => rmSync(dir, { recursive: true, force: true }));
     const file = join(dir, 'history');
     assert.equal(record(file, { issues: ['service/web'] }).status, 'alert');
     assert.equal(record(file, { issues: [] }, 1).status, 'recovered');
     assert.equal(JSON.parse(readFileSync(file + '.1', 'utf8')).status, 'alert');
     assert.equal(record(file, { issues: [] }).status, 'ok');
});

test('requires anonymous denial and correct origin, checks TLS and suppresses error details', async () => {
     const origin = 'https://example.invalid';
     function reply(status, days, allowed = origin) {
          return (url, options, respond) => {
               assert.equal(url.pathname, '/api/users/user/profile');
               assert.deepEqual(options.headers, { Origin: origin });
               respond({ statusCode: status, headers: { 'access-control-allow-origin': allowed },
                    socket: { getPeerCertificate: () => ({ valid_to: new Date(Date.now() + days * 86400000).toUTCString() }) },
                    resume() {} });
               return new EventEmitter();
          };
     }
     assert.deepEqual((await probe(origin, undefined, reply(401, 10))).issues, []);
     assert.deepEqual((await probe(origin, undefined, reply(200, 2))).issues, ['gateway/anonymous-profile', 'tls/expiry']);
     assert.deepEqual((await probe(origin, undefined, reply(401, 10, '*'))).issues, ['gateway/anonymous-profile']);
     const failed = await probe(origin, undefined, () => {
          const req = new EventEmitter();
          queueMicrotask(() => req.emit('error', Error('private details')));
          return req;
     });
     assert.deepEqual(failed, { issues: ['gateway/https'] });
});
