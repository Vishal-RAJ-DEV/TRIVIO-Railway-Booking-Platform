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
     const queueTest = process.env.TEST_STANDBY === '1';
     const first = randomUUID();
     const second = randomUUID();
     const standby = require('../src/services/standby.service');
     const users = require('dotenv').parse(require('fs').readFileSync('../user-service/.env'));
     const url = new URL(users.DATABASE_URL);
     assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
     assert.equal(url.pathname, '/user_service_database');
     const db = new (require('pg').Client)({ connectionString: users.DATABASE_URL });
     await db.connect();
     t.after(async () => {
          try { await db.query('DELETE FROM "User" WHERE id=$1', [userId]); }
          finally { await db.end(); }
     });
     await db.query('INSERT INTO "User" (id, "firstName", "lastName", email, "updatedAt") VALUES ($1,$2,$3,$4,NOW())',
          [userId, 'Test', 'Passenger', userId + '@example.invalid']);
     const savedId = randomUUID();
     await db.query('INSERT INTO "SavedPassenger" (id, "userId", name, age, gender) VALUES ($1,$2,$3,$4,$5)',
          [savedId, userId, 'Local Test', 30, 'OTHER']);
     const saved = (await db.query('SELECT name, age, gender FROM "SavedPassenger" WHERE id=$1', [savedId])).rows[0];
     const paymentOrderId = randomUUID();
     t.after(async () => {
          try {
               if (queueTest) {
                    const where = { userId: { in: [first, second] } };
                    await prisma.waitEntry.deleteMany({ where });
                    for (const offer of await prisma.booking.findMany({ where })) {
                         if (offer.status === 'PAYMENT_PENDING') await service.cancelBooking(offer.id, offer.userId);
                         await prisma.idempotencyRecord.deleteMany({ where: { eventKey: 'booking:' + offer.idempotencyKey } });
                         await prisma.booking.deleteMany({ where: { ...where, id: offer.id } });
                    }
               }
               for (const row of await prisma.booking.findMany({ where: { userId } })) {
                    if (['CONFIRMED', 'PAYMENT_PENDING', 'SEATS_HELD'].includes(row.status)) {
                         await service.cancelBooking(row.id, userId);
                    }
                    await prisma.$transaction([
                         prisma.idempotencyRecord.deleteMany({ where: { eventKey: 'booking:' + row.idempotencyKey } }),
                         prisma.booking.deleteMany({ where: { id: row.id, userId, status: { in: ['CANCELLED', 'EXPIRED', 'FAILED'] } } }),
                    ]);
               }
          } finally {
               await Promise.all([prisma.$disconnect(), RedisClient.closeConnection()]);
          }
     });

     t.mock.method(paymentClient, 'createPaymentOrder', async (id, amount) => ({
          paymentOrderId, gatewayOrderId: 'test-' + id, amount, currency: 'INR', keyId: 'local',
     }));
     t.mock.method(paymentClient, 'getPaymentStatus', async () => ({
          bookingId: paymentClient.createPaymentOrder.mock.calls[0].arguments[0],
          userId, status: 'CREATED', amount: seat.price, gatewayOrderId: 'test', keyId: 'local',
     }));
     const rejectedRefund = process.env.TEST_REJECTED_REFUND === '1';
     t.mock.method(paymentClient, 'initiateRefund', async () => {
          if (rejectedRefund) throw new Error('Simulated provider rejection');
          return { status: 'INITIATED' };
     });
     t.mock.method(userClient, 'getUserById', async () => ({ email: 'test@example.invalid', offerEmails: true, firstName: 'Test' }));
     t.mock.method(producer, 'sendMessage', async () => {});

     if (queueTest) {
          const running = await fetch('http://localhost:4005/health').then(() => true, () => false);
          assert.equal(running, false, 'Stop the live booking worker for the isolated queue test');
          assert.equal(await prisma.waitEntry.count({ where: { status: 'WAITING' } }), 0);
     }
     const changeTest = process.env.TEST_CHANGES === '1';
     const coachTest = changeTest || queueTest || process.env.TEST_COACH === '1';
     const origin = coachTest ? 'NDLS' : 'JP';
     const destination = queueTest ? 'KOTA' : coachTest ? 'MMCT' : 'BTE';
     const params = new URLSearchParams({ from: origin, to: destination, date: departureDates().at(-1) });
     const response = await fetch('http://localhost:4002/trains?' + params);
     const { data } = await response.json();
     const { schedule, from, to } = data.trains.find(train => train.trainNumber === (coachTest ? '99007' : '12196'));
     const { scheduleId } = schedule;
     const getSeats = async () => (await inventoryClient.getSeats(scheduleId, {
          fromSeq: from.sequenceNumber, toSeq: to.sequenceNumber,
     })).seats;
     const seat = (await getSeats()).find(row => row.status === 'AVAILABLE' && (!coachTest || row.coachCode === 'B2'));
     assert.ok(seat);
     if (changeTest) {
          const changes = require('../src/services/ticketChanges');
          const other = (await getSeats()).find(s => s.coachCode === 'B2' && s.status === 'AVAILABLE' && s.seatId !== seat.seatId);
          const result = await service.createBooking(userId, scheduleId, [seat.seatId, other.seatId],
               [saved, { ...saved, name: 'Senior Test', age: 60 }], key, from.stationId, to.stationId,
               from.sequenceNumber, to.sequenceNumber, null, true);
          assert.equal(result.totalAmount, 2375);
          await service.handlePaymentSuccess(paymentOrderId, randomUUID(), result.totalAmount);
          const issued = await service.getBooking(result.bookingId, userId);
          assert.equal(issued.status, 'CONFIRMED');
          const passenger = issued.passengers.find(p => p.seatId === other.seatId);
          await assert.rejects(service.cancelBooking(issued.id, userId, issued.pnr), /newer trip/);
          await assert.rejects(changes.cancelPassenger(issued.id, first, passenger.id), /not found/i);
          const cancelled = await changes.cancelPassenger(issued.id, userId, passenger.id);
          assert.equal(cancelled.amount, 1125);
          assert.ok(cancelled.requested && cancelled.released);
          await changes.cancelPassenger(issued.id, userId, passenger.id);
          assert.equal(paymentClient.initiateRefund.mock.callCount(), 1);
          const remaining = await service.getBooking(issued.id, userId);
          assert.equal(remaining.totalAmount, 1250);
          assert.equal(remaining.passengers.length, 1);
          assert.equal(remaining.pnr, issued.pnr);
          assert.equal(remaining.status, 'CONFIRMED');
          const available = await getSeats();
          assert.equal(available.find(s => s.seatId === other.seatId).segmentStatus, 'AVAILABLE');
          assert.equal(available.find(s => s.seatId === seat.seatId).segmentStatus, 'UNAVAILABLE');
          await assert.rejects(changes.cancelPassenger(issued.id, userId, remaining.passengers[0].id), /last passenger/);
          const replacementOrder = randomUUID();
          paymentClient.createPaymentOrder.mock.mockImplementationOnce(async (id, amount) => ({
               paymentOrderId: replacementOrder, gatewayOrderId: 'test-replacement', amount, currency: 'INR', keyId: 'local',
          }));
          params.set('date', departureDates().at(-2));
          const alternatives = await (await fetch('http://localhost:4002/trains?' + params)).json();
          const next = alternatives.data.trains.find(train => train.trainNumber === '99007');
          const nextId = next.schedule.scheduleId;
          const seats = await inventoryClient.getSeats(nextId, { fromSeq: from.sequenceNumber, toSeq: to.sequenceNumber });
          const free = seats.seats.find(s => s.segmentStatus === 'AVAILABLE');
          const replacement = await service.createBooking(userId, nextId, [free.seatId], [saved], randomUUID(),
               from.stationId, to.stationId, from.sequenceNumber, to.sequenceNumber);
          await assert.rejects(service.cancelBooking(issued.id, userId, replacement.pnr), /newer trip/);
          await service.handlePaymentSuccess(replacementOrder, randomUUID(), replacement.totalAmount);
          await service.cancelBooking(issued.id, userId, replacement.pnr);
          assert.equal((await service.getBooking(replacement.bookingId, userId)).status, 'CONFIRMED');
          assert.deepEqual(paymentClient.initiateRefund.mock.calls.map(c => c.arguments[1]), [1125, 1250]);
          return;
     }
     const submit = () => service.createBooking(userId, scheduleId, [seat.seatId],
          [saved], key,
          from.stationId, to.stationId, from.sequenceNumber, to.sequenceNumber);
     const result = await submit();
     assert.equal(result.status, 'PAYMENT_PENDING');
     assert.match(result.pnr, /^\d{10}$/);
     assert.equal((await service.getByPnr(result.pnr, userId)).cancellationQuote.refund, 0);
     await assert.rejects(service.getByPnr(result.pnr, first), /not found/i);
     const recovered = await submit();
     assert.equal(recovered.bookingId, result.bookingId);
     assert.equal(recovered.paymentOrder.gatewayOrderId, 'test');
     assert.equal(recovered.journey.from.code, origin);
     await assert.rejects(service.createBooking(userId, scheduleId, [seat.seatId],
          [{ name: 'Changed', age: 30, gender: 'OTHER' }], key, from.stationId, to.stationId),
          err => err.code === 'ATTEMPT_CHANGED');
     assert.equal(paymentClient.createPaymentOrder.mock.callCount(), 1);

     if (process.env.TEST_EXPIRED_HOLD === '1') {
          await prisma.booking.update({
               where: { id: result.bookingId }, data: { lockExpiresAt: new Date(Date.now() - 1000) },
          });
          await service.handlePaymentSuccess(paymentOrderId, randomUUID(), seat.price);
          const expired = await service.getBooking(result.bookingId, userId);
          assert.equal(expired.status, 'EXPIRED');
          assert.equal(expired.paymentOrder, null);
          assert.equal(paymentClient.initiateRefund.mock.callCount(), 1);
          assert.equal((await service.getByPnr(result.pnr, userId)).status, 'EXPIRED');
          assert.equal((await getSeats()).find(s => s.seatId === seat.seatId).segmentStatus, 'AVAILABLE');
          return;
     }
     const paymentId = randomUUID();
     await service.handlePaymentSuccess(paymentOrderId, paymentId, seat.price);
     await service.handlePaymentSuccess(paymentOrderId, paymentId, seat.price);
     await db.query('UPDATE "SavedPassenger" SET name=$1 WHERE id=$2', ['Edited Name', savedId]);
     const issued = await service.getBooking(result.bookingId, userId);
     assert.equal(issued.status, 'CONFIRMED');
     if (coachTest) {
          const expected = queueTest ? Math.round(1250 * 465 / 1384) : 1250;
          assert.equal(paymentClient.createPaymentOrder.mock.calls[0].arguments[1], expected);
          assert.equal(issued.totalAmount, expected);
          assert.equal(issued.seats[0].coachCode, 'B2');
          assert.equal(issued.seats[0].berthNumber, seat.berthNumber);
          assert.equal(issued.seats[0].travelClass, '3A');
     }
     assert.equal(issued.passengers[0].name, 'Local Test');
     assert.equal(issued.passengers[0].seatId, seat.seatId);
     await assert.rejects(service.getBooking(result.bookingId, randomUUID()), /not found/i);
     const history = await service.getUserBookings(userId, { period: 'upcoming', search: origin.toLowerCase(), status: 'CONFIRMED' });
     assert.equal(history.bookings[0].journey.from.code, origin);
     assert.equal((await service.getUserBookings(userId, { period: 'past' })).pagination.total, 0);
     assert.equal(producer.sendMessage.mock.callCount(), 1);
     const confirmation = producer.sendMessage.mock.calls[0].arguments[2];
     assert.equal(confirmation.pnr, issued.pnr);
     const { getBookingConfirmedTemplate } = require('../../notification-service/src/templates');
     assert.ok(getBookingConfirmedTemplate(confirmation).includes(issued.pnr));
     assert.equal(confirmation.fromStationName, from.name);
     assert.equal(confirmation.toStationName, to.name);
     assert.equal((await getSeats()).find(s => s.seatId === seat.seatId).segmentStatus, 'UNAVAILABLE');
     assert.equal(issued.pnr, result.pnr);
     assert.equal(issued.cancellationQuote.refund, seat.price);
     assert.equal(issued.cancellationQuote.fee, 0);
     let secondId;
     if (queueTest) {
          // Limit the inventory view to one real berth. Holds and releases use the live inventory service.
          const original = inventoryClient.getSeats.bind(inventoryClient);
          t.mock.method(inventoryClient, 'getSeats', async (...args) => {
               const response = await original(...args);
               return { ...response, seats: response.seats.filter(s => s.seatId === seat.seatId) };
          });
          const request = { scheduleId, fromStationId: from.stationId, toStationId: to.stationId,
               travelClass: '3A', price: seat.price, passenger: saved };
          await assert.rejects(standby.join(first, { ...request, price: 1 }), /Fare changed/);
          const entry = await standby.join(first, request);
          await assert.rejects(standby.join(first, request), /already/);
          secondId = (await standby.join(second, request)).id;
          assert.equal((await standby.list(first))[0].status, 'RAC');
          assert.equal((await standby.list(second))[0].rank, 2);
          await assert.rejects(standby.leave(second, entry.id), /not found/i);
          await standby.promote();
          assert.equal(paymentClient.createPaymentOrder.mock.callCount(), 1);
     }
     const cancelled = await service.cancelBooking(result.bookingId, userId);
     assert.equal(cancelled.status, 'CANCELLED');
     assert.equal(cancelled.refundInitiated, !rejectedRefund);
     const cancellation = producer.sendMessage.mock.calls.at(-1).arguments[2];
     assert.equal(cancellation.refundReviewRequired, rejectedRefund);
     assert.equal(cancellation.refundAmount, rejectedRefund ? 0 : seat.price);
     const closed = await submit();
     assert.equal(closed.status, 'CANCELLED');
     assert.equal(closed.paymentOrder, null);
     assert.equal(paymentClient.initiateRefund.mock.callCount(), 1);
     assert.equal((await service.getByPnr(result.pnr, userId)).status, 'CANCELLED');
     if (queueTest) {
          await assert.rejects(service.createBooking(second, scheduleId, [seat.seatId], [saved], randomUUID(),
               from.stationId, to.stationId), /priority/);
          paymentClient.createPaymentOrder.mock.mockImplementation(async (id, amount) => ({
               paymentOrderId: randomUUID(), gatewayOrderId: 'test-' + id, amount, currency: 'INR', keyId: 'local',
          }));
          await Promise.all([standby.promote(), standby.promote()]);
          assert.equal(producer.sendMessage.mock.calls.filter(call => call.arguments[0] === 'notification.booking-email').length, 1);
          const [entry] = await standby.list(first);
          assert.equal(entry.status, 'OFFERED');
          const alerts = require('../src/services/alert.service');
          const inbox = await alerts.list(first, {});
          assert.equal(inbox.unread, 1);
          assert.equal(inbox.items[0].kind, 'SEAT_OFFER');
          assert.equal(inbox.items[0].booking.id, entry.offer.id);
          assert.equal((await prisma.waitEntry.findUnique({ where: { id: entry.id } })).passenger, null);
          assert.ok(new Date(entry.offer.lockExpiresAt).getTime() > Date.now());
          assert.notEqual(entry.offer.pnr, issued.pnr);
          assert.equal(paymentClient.createPaymentOrder.mock.callCount(), 2);
          assert.equal((await standby.list(second))[0].status, 'RAC');
          assert.equal((await getSeats())[0].segmentStatus, 'UNAVAILABLE');
          await standby.leave(second, secondId);
          assert.deepEqual(await standby.list(second), []);
          await service.cancelBooking(entry.offer.id, first);
          const changed = await alerts.list(first, {});
          assert.equal(changed.unread, 1);
          assert.equal(changed.items[0].kind, 'CANCELLED');
          assert.ok(changed.items[1].readAt);
          assert.deepEqual(await standby.list(first), []);
     }
     assert.equal((await getSeats()).find(s => s.seatId === seat.seatId).segmentStatus, 'AVAILABLE');
});
