// Run explicitly from booking-service with the local seeded stack running.
// Test doubles are scoped to this process. No external payments or email.
require('dotenv').config();
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { config } = require('../src/config');
const { departureDates } = require('../../admin-service/prisma/railway.data');

test('local booking, duplicate submission, confirmation, cancellation and release', async t => {
     assert.equal(config.NODE_ENV, 'development');
     for (const url of [config.DATABASE_URL, config.REDIS_URL, config.INVENTORY_SERVICE_URL, config.ADMIN_SERVICE_URL]) {
          assert.ok(['localhost', '127.0.0.1'].includes(new URL(url).hostname));
     }
     assert.equal(new URL(config.DATABASE_URL).pathname, '/booking_service_database');
     const prisma = require('../src/config/prisma');
     const { RedisClient } = require('../src/config/redis');
     const service = require('../src/services/booking.service');
     const { inventoryClient } = require('../src/services/inventoryClient');
     const { paymentClient } = require('../src/services/paymentClient');
     const { userClient } = require('../src/services/userClient');
     const producer = require('../src/kafka/producer/booking.producer');

     const key = randomUUID();
     const userId = randomUUID();
     const paymentOrderId = randomUUID();
     t.after(async () => {
          try {
               const row = await prisma.booking.findFirst({ where: { userId, idempotencyKey: key } });
               if (row) {
                    if (['CONFIRMED', 'PAYMENT_PENDING', 'SEATS_HELD'].includes(row.status)) {
                         await service.cancelBooking(row.id, userId);
                    }
                    await prisma.$transaction([
                         prisma.idempotencyRecord.deleteMany({ where: { eventKey: 'booking:' + key } }),
                         prisma.booking.deleteMany({ where: { id: row.id, userId, status: 'CANCELLED' } }),
                    ]);
               }
          } finally {
               await Promise.all([prisma.$disconnect(), RedisClient.closeConnection()]);
          }
     });

     t.mock.method(paymentClient, 'createPaymentOrder', async (id, amount) => ({
          paymentOrderId, gatewayOrderId: 'test-' + id, amount, currency: 'INR', keyId: 'local',
     }));
     t.mock.method(paymentClient, 'initiateRefund', async () => ({ status: 'INITIATED' }));
     t.mock.method(userClient, 'getUserById', async () => ({ email: 'test@example.invalid', firstName: 'Test' }));
     t.mock.method(producer, 'sendMessage', async () => {});

     const response = await fetch('http://localhost:4002/trains?from=JP&to=BTE&date=' + departureDates().at(-1));
     const { data } = await response.json();
     const { schedule, from, to } = data.trains.find(train => train.trainNumber === '12196');
     const { scheduleId } = schedule;
     const getSeats = async () => (await inventoryClient.getSeats(scheduleId, {
          fromSeq: from.sequenceNumber, toSeq: to.sequenceNumber,
     })).seats;
     const seat = (await getSeats()).find(row => row.status === 'AVAILABLE');
     assert.ok(seat);
     const submit = () => service.createBooking(userId, scheduleId, [seat.seatId],
          [{ name: 'Local Test', age: 30, gender: 'OTHER' }], key,
          from.stationId, to.stationId, from.sequenceNumber, to.sequenceNumber);
     const result = await submit();
     assert.equal(result.status, 'PAYMENT_PENDING');
     assert.equal((await submit()).bookingId, result.bookingId);
     assert.equal(paymentClient.createPaymentOrder.mock.callCount(), 1);

     const paymentId = randomUUID();
     await service.handlePaymentSuccess(paymentOrderId, paymentId, seat.price);
     await service.handlePaymentSuccess(paymentOrderId, paymentId, seat.price);
     assert.equal((await service.getBooking(result.bookingId, userId)).status, 'CONFIRMED');
     assert.equal(producer.sendMessage.mock.callCount(), 1);
     const confirmation = producer.sendMessage.mock.calls[0].arguments[2];
     assert.equal(confirmation.fromStationName, from.name);
     assert.equal(confirmation.toStationName, to.name);
     assert.equal((await getSeats()).find(s => s.seatId === seat.seatId).segmentStatus, 'UNAVAILABLE');
     const cancelled = await service.cancelBooking(result.bookingId, userId);
     assert.equal(cancelled.status, 'CANCELLED');
     assert.equal(cancelled.refundInitiated, true);
     assert.equal(paymentClient.initiateRefund.mock.callCount(), 1);
     assert.equal((await getSeats()).find(s => s.seatId === seat.seatId).segmentStatus, 'AVAILABLE');
});
