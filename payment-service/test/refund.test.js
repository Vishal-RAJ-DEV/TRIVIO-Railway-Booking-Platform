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

test('timed-out refunds require a unique receipt across provider pages and exact transaction details', async t => {
     const gateway = new RazorpayGateway('rzp_test_example', 'test', 'webhook');
     const send = t.mock.method(gateway.client.payments, 'refund', async () => { throw new Error('timeout'); });
     await assert.rejects(gateway.initiateRefund('pay_1', 40.10, 'original'), /timeout/);
     const { receipt } = send.mock.calls[0].arguments[1];
     const row = { receipt, id: 'rfnd_1', payment_id: 'pay_1', amount: 4010, currency: 'INR', status: 'processed' };
     const lookup = () => gateway.findRefundByReceipt('pay_1', 'original', 40.10, 'INR');
     const page = items => ({ count: items.length, items });
     const list = t.mock.method(gateway.client.payments, 'fetchMultipleRefund', async (id, { count, skip }) => {
          assert.equal(id, 'pay_1');
          return skip ? page([row]) : page(Array(count).fill({ ...row, receipt: null }));
     });
     assert.deepEqual(await lookup(), row);
     assert.equal(list.mock.calls[1].arguments[1].skip, 100);
     list.mock.mockImplementation(async () => page([{ ...row, receipt: 'another' }]));
     assert.equal(await lookup(), undefined);
     for (const invalid of [{ amount: 999 }, { currency: 'USD' }, { payment_id: 'other' }, { status: 'unknown' }, { id: '' }]) {
          list.mock.mockImplementation(async () => page([{ ...row, ...invalid }]));
          await assert.rejects(lookup(), /requires review/);
     }
     list.mock.mockImplementation(async () => page([row, { ...row, id: 'rfnd_2' }]));
     await assert.rejects(lookup(), /requires review/);
     list.mock.mockImplementation(async () => ({ count: 2, items: [row] }));
     await assert.rejects(lookup(), /Incomplete/);
     assert.equal(send.mock.callCount(), 1);
});
