const { test } = require('node:test');
const assert = require('node:assert/strict');
const RazorpayGateway = require('../src/services/gateways/razorpay.gateway');

test('refund retries keep a stable receipt and distinguish rejection from network errors', async t => {
     const gateway = new RazorpayGateway('rzp_test_example', 'test', 'webhook');
     const refund = t.mock.method(gateway.client.payments, 'refund', async () => {
          throw { statusCode: 400 };
     });
     const send = key => gateway.initiateRefund('payment', 385, key);
     await assert.rejects(send('first'), { statusCode: 400, code: 'REFUND_REJECTED' });
     refund.mock.mockImplementation(async () => { throw new Error('timeout'); });
     await assert.rejects(send('first'), /timeout/);
     await assert.rejects(send('second'), /timeout/);
     const [initial, retry, next] = refund.mock.calls.map(call => call.arguments[1]);
     assert.equal(initial.amount, 38500);
     assert.equal(initial.speed, 'normal');
     assert.match(initial.receipt, /^[a-f0-9]{40}$/);
     assert.deepEqual(initial, retry);
     assert.notEqual(initial.receipt, next.receipt);
});
