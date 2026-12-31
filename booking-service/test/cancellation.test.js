const test = require('node:test');
const assert = require('node:assert/strict');

test('schedule cancellation retains failed refund evidence and ignores duplicate capture', async t => {
     const row = {
          id: 'ticket', paymentOrderId: 'order', scheduleId: 'trip', userId: 'passenger',
          totalAmount: 385, version: 1, status: 'CONFIRMED', seats: [],
     };
     const closeQueue = t.mock.fn(async () => ({ count: 1 }));
     const booking = {
          findMany: async () => row.status === 'CONFIRMED' ? [{ ...row }] : [],
          findUnique: async () => ({ ...row }),
          updateMany: async ({ data }) => {
               Object.assign(row, data);
               return { count: 1 };
          },
     };
     const initiateRefund = t.mock.fn(async () => { throw new Error('Provider unavailable'); });
     const publishBookingCancelled = t.mock.fn(async () => {});
     for (const [file, exports] of [
          ['../src/config/prisma', { booking, waitEntry: { updateMany: closeQueue } }],
          ['../src/utils/distributedLock', { forceReleaseSeatLocks: async () => {} }],
          ['../src/services/paymentClient', { paymentClient: { initiateRefund } }],
          ['../src/services/userClient', { userClient: { getUserById: async () => null } }],
          ['../src/services/inventoryClient', {}],
          ['../src/services/stationClient', {}],
          ['../src/services/saga.service', {}],
          ['../src/kafka/producer/booking.producer', { publishBookingCancelled }],
     ]) {
          const id = require.resolve(file);
          require.cache[id] = { id, loaded: true, exports };
          t.after(() => { delete require.cache[id]; });
     }
     const service = require('../src/services/booking.service');
     await service.handleScheduleCancelled('trip');
     await service.handleScheduleCancelled('trip');
     await service.handlePaymentSuccess('order', 'payment', 385);
     assert.deepEqual(closeQueue.mock.calls[0].arguments[0].where, { scheduleId: 'trip', status: 'WAITING' });
     assert.equal(closeQueue.mock.calls[0].arguments[0].data.status, 'CLOSED');
     assert.equal(row.status, 'CANCELLED');
     assert.match(row.failureReason, /Refund initiation needs review/);
     assert.equal(initiateRefund.mock.callCount(), 1);
     assert.equal(publishBookingCancelled.mock.calls[0].arguments[0].refundAmount, 0);
});
