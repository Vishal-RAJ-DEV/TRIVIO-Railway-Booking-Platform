const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
require('dotenv').config();

test('Finance can retry a confirmed failed refund once after checking provider history', async t => {
     const { config } = require('../src/config');
     assert.equal(config.NODE_ENV, 'development');
     assert.ok(['localhost', '127.0.0.1'].includes(new URL(config.DATABASE_URL).hostname));
     const db = require('../src/config/prisma');
     const factory = require('../src/services/gateways/gateway.factory');
     const id = randomUUID();
     const bookingId = randomUUID();
     const payment = {
          id: randomUUID(), order_id: randomUUID(), status: 'captured', currency: 'INR',
          amount: 38500, amount_refunded: 0,
     };
     const history = [];
     const gateway = {
          fetchPayment: async () => ({ rawResponse: payment }),
          listPaymentRefunds: async () => ({ count: history.length, items: history }),
          initiateRefund: t.mock.fn(async () => ({ gatewayRefundId: randomUUID() })),
     };
     t.mock.method(factory, 'getGateway', () => gateway);
     const { initiateRefund, handleRefund } = require('../src/services/payment.service');
     const { retry } = require('../src/services/staff.service');
     const keys = ['refund:' + id];
     t.after(async () => {
          try {
               await db.idempotencyRecord.deleteMany({ where: { eventKey: { in: keys } } });
               await db.paymentAuditLog.deleteMany({ where: { paymentOrderId: id } });
               await db.refund.deleteMany({ where: { paymentOrderId: id } });
               await db.paymentOrder.deleteMany({ where: { id } });
          } finally { await db.$disconnect(); }
     });
     await db.paymentOrder.create({ data: {
          id, bookingId, userId: randomUUID(), status: 'CAPTURED', amount: 385,
          gatewayPaymentId: payment.id, gatewayOrderId: payment.order_id, idempotencyKey: id,
     } });
     const booking = { id: bookingId, paymentOrderId: id, totalAmount: 385, status: 'CANCELLED' };
     const first = await initiateRefund(id, 385, 'user_cancelled', id);
     const failed = { id: first.gatewayRefundId, payment_id: payment.id, amount: payment.amount, status: 'failed' };
     await handleRefund('refund.failed', failed);
     await handleRefund('refund.failed', failed);
     await assert.rejects(retry(booking), /require reconciliation/);
     assert.equal(gateway.initiateRefund.mock.callCount(), 1);
     history.push(failed);
     const key = 'staff-retry-' + first.refundId;
     keys.push('staff-claim:' + key, 'refund:' + key);
     const attempts = await Promise.allSettled([retry(booking), retry(booking)]);
     assert.equal(attempts.filter(row => row.status === 'fulfilled').length, 1);
     const second = attempts.find(row => row.status === 'fulfilled').value;
     assert.notEqual(second.gatewayRefundId, first.gatewayRefundId);
     const processed = { ...failed, id: second.gatewayRefundId, status: 'processed' };
     await handleRefund('refund.processed', processed);
     await handleRefund('refund.failed', failed);
     await assert.rejects(retry(booking), /eligible/);
     assert.equal(gateway.initiateRefund.mock.callCount(), 2);
     assert.equal((await db.paymentOrder.findUnique({ where: { id } })).status, 'REFUNDED');
     const actions = await db.paymentAuditLog.findMany({ where: { paymentOrderId: id } });
     assert.equal(actions.filter(row => row.action === 'REFUND_FAILED').length, 1);
     assert.equal(actions.filter(row => row.action === 'REFUND_COMPLETED').length, 1);
});
