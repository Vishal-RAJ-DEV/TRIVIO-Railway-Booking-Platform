const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
require('dotenv').config();

test('reserve partial refunds concurrently and reconcile outcomes without real payments', async t => {
     const { config } = require('../src/config');
     assert.equal(config.NODE_ENV, 'development');
     assert.ok(['localhost', '127.0.0.1'].includes(new URL(config.DATABASE_URL).hostname));
     const db = require('../src/config/prisma');
     const factory = require('../src/services/gateways/gateway.factory');
     const gateway = { initiateRefund: t.mock.fn(async () => ({ gatewayRefundId: randomUUID() })) };
     t.mock.method(factory, 'getGateway', () => gateway);
     const service = require('../src/services/payment.service');
     const id = randomUUID();
     const keys = [randomUUID(), randomUUID(), randomUUID()];
     t.after(async () => {
          try {
               await db.idempotencyRecord.deleteMany({ where: { eventKey: { in: keys.map(key => 'refund:' + key) } } });
               await db.paymentAuditLog.deleteMany({ where: { paymentOrderId: id } });
               await db.refund.deleteMany({ where: { paymentOrderId: id } });
               await db.paymentOrder.deleteMany({ where: { id } });
          } finally { await db.$disconnect(); }
     });
     await db.paymentOrder.create({ data: {
          id, amount: 100.20, userId: randomUUID(), bookingId: randomUUID(), gatewayPaymentId: id,
          idempotencyKey: id, status: 'CAPTURED',
     } });
     const request = (amount, key) => service.initiateRefund(id, amount, 'passenger_cancelled', key);
     const attempts = await Promise.allSettled(keys.slice(0, 2).map(key => request(60.10, key)));
     assert.equal(attempts.filter(row => row.status === 'fulfilled').length, 1);
     assert.equal(gateway.initiateRefund.mock.callCount(), 1);
     const first = attempts.find(row => row.value).value;
     const event = (refund, amount) => service.handleRefund('refund.processed', {
          id: refund.gatewayRefundId, amount, payment_id: id,
     });
     await event(first, 6010);
     const status = async () => (await db.paymentOrder.findUnique({ where: { id } })).status;
     assert.equal(await status(), 'PARTIALLY_REFUNDED');
     gateway.initiateRefund.mock.mockImplementationOnce(async () => { throw new Error('timeout'); });
     await assert.rejects(request(40.10, keys[2]), /timeout/);
     await assert.rejects(request(40.10, keys[2]), /reconciliation/);
     assert.equal(gateway.initiateRefund.mock.callCount(), 2);
     const { reconcileOrder } = require('../src/services/reconciliation');
     const snapshot = () => db.paymentOrder.findUnique({ where: { id }, include: { refunds: true } });
     const remote = { id: randomUUID(), payment_id: id, amount: 4010, status: 'processed' };
     gateway.findRefundByReceipt = t.mock.fn(async () => undefined);
     await reconcileOrder(await snapshot(), gateway);
     assert.equal(gateway.findRefundByReceipt.mock.callCount(), 0);
     await db.refund.update({ where: { idempotencyKey: keys[2] }, data: { createdAt: new Date(Date.now() - 120000) } });
     const stale = await snapshot();
     await reconcileOrder(stale, gateway);
     assert.equal(await status(), 'PARTIALLY_REFUNDED');
     assert.deepEqual(gateway.findRefundByReceipt.mock.calls[0].arguments, [id, keys[2], 40.10, 'INR']);
     gateway.findRefundByReceipt.mock.mockImplementation(async () => remote);
     await Promise.all([reconcileOrder(stale, gateway), reconcileOrder(stale, gateway)]);
     await event({ gatewayRefundId: remote.id }, 4010);
     assert.equal(await status(), 'REFUNDED');
     const recovered = await request(40.10, keys[2]);
     assert.equal(recovered.gatewayRefundId, remote.id);
     assert.equal(recovered.status, 'COMPLETED');
     assert.equal(gateway.initiateRefund.mock.callCount(), 2);
     assert.equal(await db.paymentAuditLog.count({ where: { paymentOrderId: id, action: 'REFUND_RECOVERED' } }), 1);
     assert.equal(await db.paymentAuditLog.count({ where: { paymentOrderId: id, action: 'REFUND_COMPLETED' } }), 2);
});
