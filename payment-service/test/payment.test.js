const test = require('node:test');
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');

// Isolate both the provider and the broker. Exercise the same event transitions
// used by the webhook and the interactive checkout verification endpoint.
test('authorization, capture, broker retry, duplicate callback and refunds', async t => {
     const order = { id: 'p1', bookingId: 'b1', currency: 'INR', amount: 385, gatewayOrderId: 'o1', status: 'CREATED' };
     const entity = { id: 'test', order_id: 'o1', amount: 38500, currency: 'INR', status: 'authorized' };
     const refund = { id: 'r1', paymentOrder: order, amount: 385, status: 'INITIATED' };
     const events = [];
     const db = {
          $transaction: fn => fn(db),
          $queryRaw: async (sql, id) => {
               assert.match(sql.join('?'), /payment_orders.*FOR UPDATE/);
               assert.equal(id, order.id);
               return [{ id }];
          },
          paymentOrder: {
               findUnique: async () => ({ ...order, refunds: [refund] }),
               updateMany: async ({ where, data }) => {
                    if (!(where.status.in || [where.status]).includes(order.status)) return { count: 0 };
                    Object.assign(order, data);
                    return { count: 1 };
               },
               update: async ({ data }) => Object.assign(order, data),
          },
          paymentAuditLog: {
               create: async ({ data }) => events.push({ id: events.length, ...data }),
               findMany: async ({ where }) => events.filter(row => row.action === where.action),
               update: async ({ where, data }) => Object.assign(events[where.id], data),
          },
          refund: {
               findUnique: async () => refund,
               findMany: async () => [refund],
               updateMany: async ({ where, data }) => {
                    if (!where.status.in.includes(refund.status)) return { count: 0 };
                    Object.assign(refund, data);
                    return { count: 1 };
               },
          },
     };
     const provider = {
          verifyWebhookSignature: () => true,
          verifyPaymentSignature: () => true,
          fetchPayment: async () => ({ rawResponse: entity }),
     };
     let offline = true;
     const send = t.mock.fn(async () => {
          if (offline) throw new Error('Simulated broker outage');
     });
     for (const [file, exports] of [
          ['../src/config/prisma', db],
          ['../src/services/gateways/gateway.factory', { getGateway: () => provider }],
          ['../src/kafka/producer/payment.producer', { publishPaymentSuccess: send, publishPaymentFailed: async () => {} }],
     ]) {
          const id = require.resolve(file);
          require.cache[id] = { id, loaded: true, exports };
          t.after(() => { delete require.cache[id]; });
     }
     const api = require('../src/services/payment.service');
     const { flushEvents } = require('../src/services/paymentEvents');
     const verify = () => api.verifyAndCapturePayment('p1', entity.id, 'test');
     const webhook = (event, payload) => api.handleWebhook(JSON.stringify({ event, payload }), 'test');
     assert.equal((await verify()).status, 'AUTHORIZED');
     assert.equal((await api.getPaymentOrder('p1')).status, 'AUTHORIZED');
     assert.equal(send.mock.callCount(), 0);
     for (const invalid of [{ amount: 1 }, { currency: 'USD' }, { status: 'captured' }]) {
          const mismatch = { ...entity, status: 'failed', ...invalid };
          await assert.rejects(webhook('payment.failed', { payment: { entity: mismatch } }), /match order/);
          assert.equal(order.status, 'CREATED');
     }
     entity.status = 'captured';
     entity.amount = 1;
     await assert.rejects(verify(), /match order/);
     entity.amount = 38500;
     await Promise.all([verify(), webhook('payment.captured', { payment: { entity } })]);
     await delay(0);
     assert.equal(events.filter(row => row.action === 'EVENT_PENDING').length, 1);
     offline = false;
     await flushEvents();
     await flushEvents();
     assert.equal(send.mock.callCount(), 2);
     assert.equal(events.filter(row => row.action === 'EVENT_SENT').length, 1);

     const payload = { refund: { entity: { id: 'ref', payment_id: entity.id, amount: entity.amount } } };
     assert.equal((await webhook('refund.created', payload)).status, 'INITIATED');
     assert.equal((await webhook('refund.failed', payload)).status, 'FAILED');
     assert.equal(order.status, 'CAPTURED');
     refund.status = 'INITIATED';
     assert.equal((await webhook('refund.processed', payload)).status, 'COMPLETED');
     assert.equal(order.status, 'REFUNDED');
     await webhook('payment.captured', { payment: { entity } });
     assert.equal(order.status, 'REFUNDED');
     assert.equal(events.filter(row => row.action === 'EVENT_SENT').length, 1);

     const { reconcileOrder } = require('../src/services/reconciliation');
     const gateway = {
          fetchOrderPayments: async () => [entity],
          fetchRefund: async () => ({ rawResponse: { ...payload.refund.entity, status: 'failed' } }),
     };
     order.status = 'FAILED';
     await reconcileOrder(order, gateway);
     await reconcileOrder(order, gateway);
     assert.equal(order.status, 'CAPTURED');
     assert.equal(events.filter(row => row.metadata?.status === 'CAPTURED').length, 2);
     Object.assign(refund, { status: 'INITIATED', gatewayRefundId: 'ref' });
     order.status = 'REFUND_INITIATED';
     await reconcileOrder({ ...order, refunds: [refund] }, gateway);
     assert.equal(refund.status, 'FAILED');
     assert.equal(order.status, 'CAPTURED');
     assert.ok(events.some(row => row.action === 'REFUND_FAILED'));

     order.status = 'CREATED';
     const failed = { ...entity, status: 'failed', id: 'different' };
     gateway.fetchOrderPayments = async () => [failed];
     await reconcileOrder(order, gateway);
     assert.equal(order.status, 'CREATED');
     failed.id = entity.id;
     failed.amount = 1;
     await assert.rejects(reconcileOrder(order, gateway), /match order/);
     failed.amount = entity.amount;
     await reconcileOrder(order, gateway);
     await reconcileOrder(order, gateway);
     assert.equal(order.status, 'FAILED');
     assert.equal(events.filter(row => row.metadata?.status === 'FAILED').length, 1);
     await delay(0);

     gateway.fetchOrderPayments = async () => [entity, { ...entity, id: 'second-capture' }];
     await assert.rejects(reconcileOrder(order, gateway), /Multiple captures/);
     assert.equal(order.status, 'FAILED');
     gateway.fetchOrderPayments = async () => [failed, entity];
     await reconcileOrder(order, gateway);
     assert.equal(order.status, 'CAPTURED');
     await delay(0);

     order.status = 'REFUND_INITIATED';
     refund.status = 'PROCESSING';
     const processed = { ...payload.refund.entity, status: 'processed', id: 'unrelated' };
     gateway.fetchRefund = async () => ({ rawResponse: processed });
     const refundOrder = { ...order, refunds: [refund] };
     await assert.rejects(reconcileOrder(refundOrder, gateway), /identifier mismatch/);
     assert.equal(refund.status, 'PROCESSING');
     processed.id = refund.gatewayRefundId;
     await reconcileOrder(refundOrder, gateway);
     await reconcileOrder(refundOrder, gateway);
     assert.equal(refund.status, 'COMPLETED');
     assert.equal(order.status, 'REFUNDED');
});
