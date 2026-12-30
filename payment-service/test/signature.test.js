const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const RazorpayGateway = require('../src/services/gateways/razorpay.gateway');

test('checkout and webhooks verify distinct secrets and reject malformed signatures', () => {
     const gateway = new RazorpayGateway('rzp_test_example', 'checkout', 'webhook');
     const raw = Buffer.from('{ "event": "test" }\n');
     const sign = (secret, body) => createHmac('sha256', secret).update(body).digest('hex');
     const signature = sign('checkout', 'order|payment');
     const webhook = sign('webhook', raw);
     assert.ok(gateway.verifyPaymentSignature('order', 'payment', signature));
     assert.ok(gateway.verifyWebhookSignature(raw, webhook));
     assert.equal(gateway.verifyWebhookSignature(raw.toString().trim(), webhook), false);
     assert.equal(gateway.verifyWebhookSignature(raw, sign('checkout', raw)), false);
     for (const invalid of [undefined, null, '', 'ab', '0'.repeat(64), signature + 'x', webhook + 'x']) {
          assert.equal(gateway.verifyPaymentSignature('order', 'payment', invalid), false);
          assert.equal(gateway.verifyWebhookSignature(raw, invalid), false);
     }
});
