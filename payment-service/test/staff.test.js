const { test } = require('node:test');
const assert = require('node:assert/strict');

test('finance retries only the matching unpaid refund and keeps a claim across ambiguous outcomes', async t => {
     const booking = { id: 'booking', paymentOrderId: 'order', status: 'CANCELLED', totalAmount: 385 };
     const order = { id: 'order', bookingId: 'booking', status: 'CAPTURED', amount: 385, currency: 'INR',
          gatewayPaymentId: 'payment', gatewayOrderId: 'provider', refunds: [] };
     const payment = { id: 'payment', order_id: 'provider', amount: 38500, currency: 'INR',
          status: 'captured', amount_refunded: 0 };
     const refunds = { count: 0, items: [] };
     const gateway = { fetchPayment: async () => ({ rawResponse: payment }), listPaymentRefunds: async () => refunds };
     const claims = new Set();
     const db = {
          paymentOrder: { findUnique: async () => order },
          idempotencyRecord: {
               create: async ({ data }) => {
                    if (claims.has(data.eventKey)) throw Object.assign(new Error('Duplicate'), { code: 'P2002' });
                    claims.add(data.eventKey);
               },
               delete: async ({ where }) => claims.delete(where.eventKey),
          },
     };
     const initiateRefund = t.mock.fn(async () => ({ status: 'INITIATED' }));
     for (const [file, exports] of [
          ['../src/config/prisma', db],
          ['../src/services/payment.service', { initiateRefund }],
          ['../src/services/gateways/gateway.factory', { getGateway: () => gateway }],
     ]) {
          const id = require.resolve(file);
          require.cache[id] = { id, loaded: true, exports };
          t.after(() => { delete require.cache[id]; });
     }
     const { retry } = require('../src/services/staff.service');
     await assert.rejects(retry({ ...booking, status: 'CONFIRMED' }), /eligible/);
     await assert.rejects(retry({ ...booking, totalAmount: 1 }), /eligible/);
     order.refunds = [{ status: 'INITIATED' }];
     await assert.rejects(retry(booking), /eligible/);
     order.refunds = [];
     payment.amount_refunded = 100;
     await assert.rejects(retry(booking), /reconciliation/);
     payment.amount_refunded = 0;
     refunds.count = 1;
     await assert.rejects(retry(booking), /reconciliation/);
     refunds.count = 0;
     assert.equal(initiateRefund.mock.callCount(), 0);
     const results = await Promise.allSettled([retry(booking), retry(booking)]);
     assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
     assert.deepEqual(initiateRefund.mock.calls[0].arguments, ['order', 385, 'user_cancelled', 'booking-cancel-refund']);
     order.refunds = [{ id: 'first', status: 'FAILED', gatewayRefundId: 'ref' }];
     refunds.count = 1;
     refunds.items = [{ id: 'ref', status: 'failed' }];
     initiateRefund.mock.mockImplementation(async () => { throw new Error('timeout'); });
     await assert.rejects(retry(booking), /timeout/);
     await assert.rejects(retry(booking), /already submitted/);
     assert.equal(initiateRefund.mock.callCount(), 2);
});
