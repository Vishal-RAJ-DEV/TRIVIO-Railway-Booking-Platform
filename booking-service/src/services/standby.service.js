const { randomUUID } = require('node:crypto');
const { Prisma } = require('@prisma/client');
const prisma = require('../config/prisma');
const { inventoryClient } = require('./inventoryClient');
const { validatePassengers } = require('./journey.service');
const booking = require('./booking.service');
const { BadRequestError, ConflictError, NotFoundError } = require('../utils/error');
const logger = require('../config/logger');

const waiting = { status: 'WAITING' };
const closed = { status: 'CLOSED', passenger: Prisma.DbNull };

function scope({ scheduleId, fromStationId, toStationId, travelClass }) {
     return { scheduleId, fromStationId, toStationId, travelClass };
}

async function inventory(scheduleId, journey, travelClass) {
     const { seats } = await inventoryClient.getSeats(scheduleId, {
          fromSeq: journey.from.sequenceNumber, toSeq: journey.to.sequenceNumber,
     });
     return seats.filter(seat => (seat.travelClass || 'STANDARD') === travelClass);
}

async function join(userId, input) {
     const route = scope(input);
     if (!['SL', '3A', '2A', 'STANDARD'].includes(route.travelClass)) throw new BadRequestError('Invalid travel class');
     const [passenger] = validatePassengers(['standby'], [input.passenger]);
     const journey = await booking.getJourney(route.scheduleId, route.fromStationId, route.toStationId);
     const seats = await inventory(route.scheduleId, journey, route.travelClass);
     if (!seats.length || seats.some(s => !s.segmentStatus)) throw new ConflictError('Class unavailable');
     if (seats.some(s => s.segmentStatus === 'AVAILABLE')) throw new ConflictError('Seats available. Refresh and choose a seat.');
     const price = Math.max(...seats.map(s => s.price));
     if (input.price !== price) throw new ConflictError('Fare changed. Refresh before joining.');
     try {
          return await prisma.waitEntry.create({
               data: { ...route, userId, passenger, journey, price, boardingAt: new Date(journey.boardingAt) },
               select: { id: true },
          });
     } catch (err) {
          if (err.code === 'P2002') throw new ConflictError('You are already in this queue.');
          throw err;
     }
}

async function leave(userId, id) {
     const result = await prisma.waitEntry.updateMany({ where: { id, userId, bookingId: null, ...waiting }, data: closed });
     if (!result.count) throw new NotFoundError('Waiting entry not found. Refresh to check for a seat offer.');
}

async function list(userId) {
     const entries = await prisma.waitEntry.findMany({
          where: { userId, boardingAt: { gt: new Date() }, status: { in: ['WAITING', 'OFFERED'] } },
          orderBy: { position: 'asc' },
     });
     const offers = await prisma.booking.findMany({
          where: { userId, id: { in: entries.map(e => e.bookingId).filter(Boolean) },
               status: { in: ['PENDING', 'SEATS_HELD', 'PAYMENT_PENDING'] }, lockExpiresAt: { gt: new Date() } },
          select: { id: true, lockExpiresAt: true, pnr: true },
     });
     const result = [];
     for (const entry of entries) {
          const { id, journey, travelClass, price, bookingId } = entry;
          const offer = offers.find(row => row.id === bookingId);
          if (bookingId && !offer) continue;
          const rank = bookingId ? null : 1 + await prisma.waitEntry.count({
               where: { ...scope(entry), ...waiting, position: { lt: entry.position } },
          });
          result.push({ id, journey, travelClass, price, rank, offer,
               status: offer ? 'OFFERED' : rank === 1 ? 'RAC' : 'WAITLIST' });
     }
     return result;
}

// Process only the oldest request in each queue per sweep. The booking transaction
// consumes the waiting row atomically, including when two workers race to promote it.
async function reconcile() {
     const claims = await prisma.waitEntry.findMany({ where: { ...waiting, bookingId: { not: null } } });
     for (const claim of claims) {
          const order = await prisma.booking.findUnique({ where: { id: claim.bookingId }, select: { status: true } });
          if (!order || ['PENDING', 'SEATS_HELD'].includes(order.status)) continue;
          const data = order.status === 'FAILED' ? { bookingId: null } : { status: 'OFFERED', passenger: Prisma.DbNull };
          await prisma.waitEntry.updateMany({ where: { id: claim.id, ...waiting, bookingId: claim.bookingId }, data });
     }
}

async function promote() {
     await reconcile();
     await prisma.waitEntry.updateMany({
          where: { ...waiting, boardingAt: { lte: new Date() } }, data: closed,
     });
     const heads = await prisma.$queryRaw`
          SELECT DISTINCT ON ("scheduleId","fromStationId","toStationId","travelClass") *
          FROM wait_entries WHERE status = 'WAITING'
          ORDER BY "scheduleId","fromStationId","toStationId","travelClass",position
     `;
     for (const entry of heads) {
          if (entry.bookingId) continue;
          try {
               const { scheduleId, journey, travelClass, fromStationId, toStationId } = entry;
               const seats = await inventory(scheduleId, journey, travelClass);
               const seat = seats.find(s => s.segmentStatus === 'AVAILABLE' && s.price <= entry.price);
               if (!seat) continue;
               await booking.createBooking(entry.userId, scheduleId, [seat.seatId], [entry.passenger],
                    'standby-' + randomUUID(), fromStationId, toStationId,
                    journey.from.sequenceNumber, journey.to.sequenceNumber, entry.id);
          } catch (error) {
               logger.warn('Standby allocation could not complete', { entryId: entry.id, code: error.code });
          }
     }
     await reconcile();
}

module.exports = { join, leave, list, promote };
