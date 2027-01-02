const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createHmac } = require('node:crypto');
const { path, testSecret } = require('./check-webhook');
const { createRelay } = require('./webhook-relay');

test('Test Mode relay forwards only signed JSON at the exact webhook path', async t => {
     const secret = testSecret();
     const relay = createRelay();
     relay.listen(0, '127.0.0.1');
     await once(relay, 'listening');
     t.after(() => relay.close());
     const url = 'http://127.0.0.1:' + relay.address().port + path;
     const body = '{ "event": "trivio.probe", "payload": {} }\n';
     const signature = createHmac('sha256', secret).update(body).digest('hex');
     const headers = { 'content-type': 'application/json', 'x-razorpay-signature': signature };
     const post = { method: 'POST', headers, body };
     assert.equal((await fetch(url)).status, 404);
     assert.equal((await fetch(url + '?query', post)).status, 404);
     assert.equal((await fetch(url, { ...post, headers: {} })).status, 415);
     assert.equal((await fetch(url, { ...post, body: body.trim() })).status, 403);
     assert.equal((await fetch(url, { ...post, body: 'x'.repeat(102401) })).status, 413);
     assert.equal((await fetch(url, post)).status, 200);
});
