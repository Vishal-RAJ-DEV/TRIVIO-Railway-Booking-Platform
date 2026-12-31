const prisma = require('../config/prisma');
const { inventoryClient } = require('./inventoryClient');
const { paymentClient } = require('./paymentClient');
const { BadRequestError, ConflictError, NotFoundError } = require('../utils/error');
const logger = require('../config/logger');

const SENIOR_LIMIT = 4;

function fare(seat, passenger, trainNumber, senior) {
     if (senior && trainNumber !== '99007') throw new BadRequestError('Senior quota is only available on demo train 99007');
     const eligible = senior && passenger.age >= 60;
     return { ...seat, basePrice: seat.price, quota: eligible ? 'SENIOR' : 'GENERAL',
          price: eligible ? Math.round(seat.price * 90) / 100 : seat.price };
}

async function reserveQuota(tx, scheduleId, seats) {
     const count = seats.filter(s => s.quota === 'SENIOR').length;
     if (!count) return;
     // Serialize competing claims for this departure until the booking transaction commits.
     await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${scheduleId}))`;
     const used = await tx.bookingSeat.count({
          where: { quota: 'SENIOR', booking: { scheduleId, status: { notIn: ['CANCELLED', 'FAILED', 'EXPIRED'] } } },
     });
     if (used + count > SENIOR_LIMIT) throw new ConflictError('Senior quota unavailable. Choose General or another departure.');
}

function beforeBoarding(row) {
     return row.status === 'CONFIRMED' && row.boardingAt && new Date(row.boardingAt).getTime() > Date.now();
}

function checkReplacement(original, replacement) {
     const roster = row => JSON.stringify(row.passengers.map(p => [p.name.trim().toLowerCase(), p.age, p.gender]).sort());
     if (!replacement || !beforeBoarding(replacement) || replacement.userId !== original.userId ||
          replacement.scheduleId === original.scheduleId || replacement.fromStationId !== original.fromStationId ||
          replacement.toStationId !== original.toStationId || replacement.createdAt <= original.createdAt ||
          roster(original) !== roster(replacement)) {
          throw new ConflictError('Confirm a newer trip for the same passengers and route on a different departure first.');
     }
}

// A durable claim keeps retries scoped to the original booking and seat, even if the seat is resold.
async function deliver(passengerId) {
     const claimed = await prisma.passengerCancellation.updateMany({
          where: { passengerId, requested: false, retryAt: { lte: new Date() }, attempts: { lt: 5 } },
          data: { attempts: { increment: 1 }, retryAt: new Date(Date.now() + 120000) },
     });
     if (!claimed.count) return;
     const change = await prisma.passengerCancellation.findUnique({ where: { passengerId }, include: { booking: true } });
     const { booking } = change;
     try {
          if (!change.released) {
               await inventoryClient.cancelBooking(booking.scheduleId, booking.id, booking.userId, change.seatId);
               await prisma.passengerCancellation.update({ where: { passengerId }, data: { released: true } });
          }
          await paymentClient.initiateRefund(booking.paymentOrderId, change.amount, 'passenger_cancelled', 'seat-' + passengerId);
          await prisma.passengerCancellation.update({ where: { passengerId }, data: { requested: true } });
     } catch (error) {
          logger.warn('Passenger cancellation needs reconciliation', { passengerId, attempt: change.attempts, code: error.code });
     }
}

async function retryPending() {
     const pending = await prisma.passengerCancellation.findMany({
          where: { requested: false, retryAt: { lte: new Date() }, attempts: { lt: 5 } },
          take: 10, orderBy: { retryAt: 'asc' },
     });
     for (const row of pending) await deliver(row.passengerId);
}

async function cancelPassenger(bookingId, userId, passengerId) {
     await prisma.$transaction(async tx => {
          const booking = await tx.booking.findFirst({
               where: { id: bookingId, userId }, include: { seats: true, passengers: true, changes: true },
          });
          if (!booking) throw new NotFoundError('Booking not found');
          if (booking.changes.some(c => c.passengerId === passengerId)) return;
          const passenger = booking.passengers.find(p => p.id === passengerId);
          const seat = booking.seats.find(s => s.seatId === passenger?.seatId);
          if (!passenger || !seat) throw new NotFoundError('Passenger not found');
          if (!beforeBoarding(booking) || !booking.paymentOrderId || booking.seatCount < 2) {
               throw new ConflictError('Only confirmed groups can cancel a passenger before boarding. Use full cancellation for the last passenger.');
          }
          const remaining = booking.seats.filter(s => s.id !== seat.id).reduce((sum, s) => sum + Math.round(s.price * 100), 0);
          const claimed = await tx.booking.updateMany({
               where: { id: bookingId, version: booking.version, status: 'CONFIRMED', boardingAt: { gt: new Date() } },
               data: { version: { increment: 1 }, totalAmount: remaining / 100, seatCount: { decrement: 1 } },
          });
          if (!claimed.count) throw new ConflictError('Ticket changed. Refresh before cancelling.');
          await tx.passengerCancellation.create({ data: {
               bookingId, passengerId, name: passenger.name, seatId: seat.seatId, amount: seat.price,
          } });
          await tx.passenger.delete({ where: { id: passengerId } });
          await tx.bookingSeat.delete({ where: { id: seat.id } });
     });
     await deliver(passengerId);
     return prisma.passengerCancellation.findUnique({ where: { passengerId } });
}

module.exports = { fare, reserveQuota, checkReplacement, beforeBoarding, cancelPassenger, retryPending };
