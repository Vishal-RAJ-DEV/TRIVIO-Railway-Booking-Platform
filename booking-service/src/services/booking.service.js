const { Prisma } = require('@prisma/client');
const changes = require('./ticketChanges');
const { cancellationQuote } = require('./cancellationQuote');
const prisma = require('../config/prisma');
const logger = require('../config/logger');
const { config } = require('../config');
const { inventoryClient, extractError: extractInventoryError } = require('./inventoryClient');
const { paymentClient, extractError: extractPaymentError } = require('./paymentClient');
const { userClient } = require('./userClient');
const { stationClient } = require('./stationClient');
const { acquireSeatLocks, releaseSeatLocks, forceReleaseSeatLocks } = require('../utils/distributedLock');
const saga = require('./saga.service');
const bookingProducer = require('../kafka/producer/booking.producer');
const { BadRequestError, NotFoundError, ConflictError, StaleStateError } = require('../utils/error');

// ─── Optimistic Lock Helper (CAS — Compare-And-Swap) ────────────────────────
// Atomically updates booking status ONLY IF the version hasn't changed since read.
// Returns the updated booking or throws StaleStateError if another process got there first.

const casUpdateBooking = async (bookingId, expectedVersion, data, db = prisma) => {
     const result = await db.booking.updateMany({
          where: { id: bookingId, version: expectedVersion },
          data: { ...data, version: { increment: 1 } },
     });

     if (result.count === 0) {
          throw new StaleStateError(
               `Booking ${bookingId} was modified by another process (expected version ${expectedVersion})`
          );
     }
};

// ─── Notification Enrichment Helpers ─────────────────────────────────────────
// Looks up user (and optionally stations) so booking events can carry email/firstName
// directly. Failures here must never break the booking workflow — log and return null.

const fetchUserForNotification = async (userId) => {
     try {
          const user = await userClient.getUserById(userId);
          return user ? { email: user.email, firstName: user.firstName, offerEmails: user.offerEmails, confirmationEmails: user.confirmationEmails } : {};
     } catch (err) {
          logger.warn('Failed to enrich booking event with user details', {
               userId,
               error: err.message,
          });
          return {};
     }
};

const fetchStationName = async (stationId) => {
     if (!stationId) return null;
     try {
          const station = await stationClient.getStationById(stationId);
          return station ? station.name : null;
     } catch (err) {
          logger.warn('Failed to enrich booking event with station name', {
               stationId,
               error: err.message,
          });
          return null;
     }
};

// ─── Idempotency Helper ──────────────────────────────────────────────────────

const { resolveJourney, validatePassengers } = require('./journey.service');
const { createHash } = require('node:crypto');
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

const getJourney = async (scheduleId, from, to) => {
     if (![scheduleId, from, to].every(id => typeof id === 'string' && id.trim())) {
          throw new BadRequestError('Select a schedule and both stations');
     }
     try {
          return resolveJourney(await stationClient.getTimetable(scheduleId), from, to);
     } catch (err) {
          if (err.response?.status === 404) throw new NotFoundError('Schedule not found');
          throw err;
     }
};

// A retry recovers the current booking, never a cached payment instruction.
const recoverAttempt = async (eventKey, fingerprint, userId) => {
     const attempt = await prisma.idempotencyRecord.findUnique({ where: { eventKey } });
     if (!attempt) return null;
     if (attempt.response.fingerprint !== fingerprint) {
          throw new ConflictError('Booking request changed. Start a new attempt.', 'ATTEMPT_CHANGED');
     }
     const current = await getBooking(attempt.response.bookingId, userId);
     return { ...current, bookingId: current.id, recovered: true };
};

// --- SEGMENT BOOKING: Added fromStationId, toStationId, fromSeq, toSeq params ---
const createBooking = async (userId, scheduleId, seatIds, passengers, idempotencyKey, fromStationId, toStationId, fromSeq, toSeq, standbyId = null, senior = false) => {
     // 1. Validate input
     if (!scheduleId || !seatIds || !Array.isArray(seatIds) || seatIds.length === 0) {
          throw new BadRequestError('scheduleId and seatIds (non-empty array) are required');
     }
     if (!passengers || !Array.isArray(passengers) || passengers.length === 0) {
          throw new BadRequestError('passengers (non-empty array) is required');
     }
     if (seatIds.length !== passengers.length) {
          throw new BadRequestError('Number of seats must match number of passengers');
     }
     if (typeof idempotencyKey !== 'string' || !idempotencyKey.trim() || idempotencyKey.length > 128) {
          throw new BadRequestError('Invalid idempotency key');
     }
     passengers = validatePassengers(seatIds, passengers);
     idempotencyKey = digest([userId, idempotencyKey]);
     const eventKey = 'booking:' + idempotencyKey;
     const fingerprint = digest([scheduleId, seatIds, passengers, fromStationId, toStationId, ...(senior ? ['SENIOR'] : [])]);
     const previous = await recoverAttempt(eventKey, fingerprint, userId);
     if (previous) return previous;

     const journey = await getJourney(scheduleId, fromStationId, toStationId);
     if ((fromSeq != null && fromSeq !== journey.from.sequenceNumber) ||
          (toSeq != null && toSeq !== journey.to.sequenceNumber)) {
          throw new BadRequestError('Station sequence does not match this schedule');
     }
     fromSeq = journey.from.sequenceNumber;
     toSeq = journey.to.sequenceNumber;

     // 3. Fetch schedule availability and seat details from inventory
     const availability = await inventoryClient.getAvailability(scheduleId);
     if (availability.status !== 'ACTIVE') {
          throw new BadRequestError('Schedule is not active');
     }

     if (journey.trainId !== availability.trainId || new Date(journey.departureDate).getTime() !== new Date(availability.departureDate).getTime()) throw new ConflictError('Schedule changed');
     const ttl = Math.min(600, config.BOOKING_TTL_SECONDS, config.LOCK_TTL_SECONDS,
          Math.floor((Date.parse(journey.boardingAt) - Date.now()) / 1000));
     if (ttl < 1) throw new ConflictError('Boarding time has passed');
     const lockExpiresAt = new Date(Date.now() + ttl * 1000);

     const seatData = await inventoryClient.getSeats(scheduleId, {
          fromSeq: fromSeq || undefined,
          toSeq: toSeq || undefined,
     });
     const seatMap = new Map(seatData.seats.map(s => [s.seatId, s]));

     // Verify all requested seats exist and are available
     const bookingSeats = [];
     let totalAmount = 0;
     for (const seatId of seatIds) {
          const seat = seatMap.get(seatId);
          if (!seat) {
               throw new NotFoundError(`Seat ${seatId} not found in schedule`);
          }
          // --- SEGMENT BOOKING: Use segmentStatus when available for segment-aware validation ---
          const isAvailable = (fromSeq && toSeq && seat.segmentStatus !== undefined)
               ? seat.segmentStatus === 'AVAILABLE'
               : seat.status === 'AVAILABLE';
          if (!isAvailable) {
               throw new ConflictError(`Seat #${seat.seatNumber} is not available for this segment`, 'SEATS_UNAVAILABLE');
          }
          const priced = changes.fare(seat, passengers[bookingSeats.length], availability.trainNumber, senior);
          bookingSeats.push(priced);
          totalAmount = Math.round((totalAmount + priced.price) * 100) / 100;
     }

     // 4. Sort seatIds (deadlock prevention for distributed locks)
     const sortedSeatIds = [...seatIds].sort();

     // 5. Acquire Redis distributed locks (segment-aware keys for segment bookings)
     const { acquired, lockValue } = await acquireSeatLocks(
          scheduleId,
          sortedSeatIds,
          `pre-${Date.now()}`, // temporary ID before booking is created
          ttl,
          fromSeq,  // --- SEGMENT BOOKING: include in lock key
          toSeq     // --- SEGMENT BOOKING: include in lock key
     );

     if (!acquired) {
          const replay = await recoverAttempt(eventKey, fingerprint, userId);
          if (replay) return replay;
          throw new ConflictError(
               'One or more seats are being booked by another user. Please try again.',
               'SEATS_LOCKED'
          );
     }

     let booking;
     try {
          // 6. Reserve the attempt atomically with the booking.
          booking = await prisma.$transaction(async tx => {
               const priority = await tx.waitEntry.findFirst({
                    where: { scheduleId, fromStationId, toStationId, status: 'WAITING',
                         travelClass: { in: [...new Set(bookingSeats.map(s => s.travelClass || 'STANDARD'))] } },
                    orderBy: { position: 'asc' },
               });
               if ((priority?.id || null) !== standbyId) {
                    throw new ConflictError('A waiting passenger has priority. Refresh availability.');
               }
               await changes.reserveQuota(tx, scheduleId, bookingSeats);
               const row = await tx.booking.create({
                    data: {
                         userId,
                         scheduleId,
                         journey,
                         boardingAt: new Date(journey.boardingAt),
                         trainId: availability.trainId,
                         trainNumber: availability.trainNumber,
                         trainName: availability.trainName,
                         departureDate: new Date(availability.departureDate),
                         status: 'PENDING',
                         totalAmount,
                         seatCount: seatIds.length,
                         fromStationId: fromStationId || null,  // --- SEGMENT BOOKING
                         toStationId: toStationId || null,      // --- SEGMENT BOOKING
                         fromSeq: fromSeq || null,              // --- SEGMENT BOOKING
                         toSeq: toSeq || null,                  // --- SEGMENT BOOKING
                         idempotencyKey,
                         lockExpiresAt,
                         seats: {
                              create: bookingSeats.map((seat, index) => ({
                                   seatId: seat.seatId,
                                   seatNumber: seat.seatNumber,
                                   seatType: seat.seatType,
                                   coachCode: seat.coachCode, travelClass: seat.travelClass, berthNumber: seat.berthNumber,
                                   price: seat.price, basePrice: seat.basePrice, quota: seat.quota,
                              })),
                         },
                         passengers: {
                              create: passengers.map((p, index) => ({
                                   name: p.name,
                                   age: p.age,
                                   gender: p.gender,
                                   seatId: seatIds[index] || null, // use original order to match user's intended seat assignment
                              })),
                         },
                    },
                    include: { seats: true, passengers: true },
               });

               if (standbyId) {
                    const claim = await tx.waitEntry.updateMany({
                         where: { id: standbyId, userId, status: 'WAITING', bookingId: null, price: { gte: totalAmount } },
                         data: { bookingId: row.id },
                    });
                    if (!claim.count) throw new ConflictError('This queue entry has changed');
               }
               await tx.idempotencyRecord.create({
                    data: { eventKey, response: { bookingId: row.id, fingerprint, journey } },
               });
               return row;
          });

          await saga.executeHoldSeats(booking, sortedSeatIds, ttl, fromSeq, toSeq);

          // 8. Execute saga Step 2: Create payment order
          const paymentOrder = await saga.executeCreatePayment(booking);

          // Refresh booking after updates
          booking = await prisma.booking.findUnique({
               where: { id: booking.id },
               include: { seats: true, passengers: true },
          });

          if (standbyId && booking.status === 'PAYMENT_PENDING') {
               const user = await fetchUserForNotification(userId);
               if (user.offerEmails && user.email) {
                    await bookingProducer.publishSeatOffer({
                         email: user.email, bookingId: booking.id, pnr: booking.pnr, expiresAt: booking.lockExpiresAt,
                    }).catch(() => logger.warn('Seat offer email unavailable', { bookingId: booking.id }));
               }
          }

          // The order may be resumed through the authenticated booking detail.
          const response = {
               pnr: booking.pnr,
               bookingId: booking.id,
               status: booking.status,
               totalAmount: booking.totalAmount,
               lockExpiresAt: booking.lockExpiresAt,
               seats: booking.seats.map(s => ({
                    seatId: s.seatId,
                    seatNumber: s.seatNumber,
                    seatType: s.seatType,
                    coachCode: s.coachCode, travelClass: s.travelClass, berthNumber: s.berthNumber,
                    price: s.price,
               })),
               passengers: booking.passengers.map(p => ({
                    name: p.name,
                    age: p.age,
                    gender: p.gender,
               })),
               paymentOrder: {
                    paymentOrderId: paymentOrder.paymentOrderId,
                    gatewayOrderId: paymentOrder.gatewayOrderId,
                    amount: paymentOrder.amount,
                    currency: paymentOrder.currency,
                    keyId: paymentOrder.keyId,
               },
          };

          response.journey = journey;
          response.serverTime = new Date();

          return response;

     } catch (error) {
          // Compensate on failure
          logger.error(`Booking creation failed for user ${userId}`, { error: error.message });

          if (booking) {
               await saga.compensateAll(booking, sortedSeatIds);
               await prisma.booking.updateMany({
                    where: { id: booking.id, status: { in: ['PENDING', 'SEATS_HELD'] } },
                    data: {
                         status: 'FAILED',
                         failureReason: error.response?.data?.message || error.message,
                    },
               });
          }

          // Release Redis locks (segment-aware)
          await releaseSeatLocks(scheduleId, sortedSeatIds, lockValue, fromSeq, toSeq);

          if (!booking && error.code === 'P2002') {
               const replay = await recoverAttempt(eventKey, fingerprint, userId);
               if (replay) return replay;
          }
          throw error;
     }
};

// ─── Handle Payment Success (Kafka consumer) ─────────────────────────────────

const handlePaymentSuccess = async (paymentOrderId, gatewayPaymentId, amount) => {
     const booking = await prisma.booking.findUnique({
          where: { paymentOrderId },
          include: { seats: true, passengers: true },
     });

     if (!booking) {
          logger.warn(`No booking found for paymentOrderId: ${paymentOrderId}`);
          return;
     }

     // Idempotent: already confirmed
     if (booking.status === 'CONFIRMED') {
          logger.info(`Booking ${booking.id} already confirmed`);
          return;
     }

     if (['EXPIRED', 'FAILED', 'CANCELLED'].includes(booking.status)) {
          // Keep late captures visible for reconciliation. Never issue a ticket after release.
          await prisma.booking.updateMany({
               where: { id: booking.id, status: booking.status },
               data: { failureReason: booking.failureReason || 'Payment received after closure. Check refund status.' },
          });
          return;
     }
     if (booking.status === 'PAYMENT_PENDING' && (booking.lockExpiresAt <= new Date() ||
          Math.round(amount * 100) !== Math.round(booking.totalAmount * 100))) {
          await casUpdateBooking(booking.id, booking.version, {
               status: booking.lockExpiresAt <= new Date() ? 'EXPIRED' : 'FAILED',
               failureReason: 'Payment could not be applied. Check refund status.',
          });
          const heldIds = booking.seats.map(s => s.seatId);
          await saga.compensateAll(booking, heldIds);
          await forceReleaseSeatLocks(booking.scheduleId, heldIds, booking.fromSeq, booking.toSeq);
          return;
     }
     if (booking.status !== 'PAYMENT_PENDING') {
          logger.warn(`Booking ${booking.id} in unexpected status: ${booking.status}`);
          return;
     }

     const seatIds = booking.seats.map(s => s.seatId).sort();

     try {
          // Atomically claim this booking — if expiry job or cancel already changed it, bail out
          await casUpdateBooking(booking.id, booking.version, { status: 'CONFIRMING' });

          // Execute saga Step 3: Confirm seats in inventory
          await saga.executeConfirmSeats(booking, seatIds, booking.fromSeq, booking.toSeq); // --- SEGMENT BOOKING

          // Final status update (version was already incremented by CAS above)
          await prisma.booking.updateMany({
               where: { id: booking.id, status: 'CONFIRMING' },
               data: { status: 'CONFIRMED', version: { increment: 1 } },
          });

          // Release Redis locks (segment-aware)
          await forceReleaseSeatLocks(booking.scheduleId, seatIds, booking.fromSeq, booking.toSeq);

          // Publish BOOKING_CONFIRMED (retried by producer — log but don't fail the booking)
          try {
               const [userInfo, fromStationName, toStationName] = await Promise.all([
                    fetchUserForNotification(booking.userId),
                    fetchStationName(booking.fromStationId),
                    fetchStationName(booking.toStationId),
               ]);

               await bookingProducer.publishBookingConfirmed({
                    bookingId: booking.id,
                    pnr: booking.pnr,
                    userId: booking.userId,
                    email: userInfo.confirmationEmails === false ? undefined : userInfo.email,
                    firstName: userInfo.firstName,
                    scheduleId: booking.scheduleId,
                    trainNumber: booking.trainNumber,
                    trainName: booking.trainName,
                    fromStationName,
                    toStationName,
                    departureDate: booking.departureDate,
                    seats: booking.seats.map(s => ({
                         seatNumber: s.seatNumber,
                         seatType: s.seatType,
                         coachCode: s.coachCode, travelClass: s.travelClass, berthNumber: s.berthNumber,
                         price: s.price,
                    })),
                    passengers: booking.passengers.map(p => ({
                         name: p.name,
                         age: p.age,
                         gender: p.gender,
                    })),
                    totalAmount: booking.totalAmount,
               });
          } catch (err) {
               logger.error('CRITICAL: Failed to publish BOOKING_CONFIRMED after retries — notification/search may be stale', {
                    bookingId: booking.id,
                    error: err.message,
               });
          }

          logger.info(`Booking ${booking.id} confirmed successfully`);

     } catch (error) {
          // If StaleStateError, another process already handled this booking — do nothing
          if (error.code === 'STALE_STATE') {
               logger.info(`Booking ${booking.id} already handled by another process, skipping`);
               return;
          }

          logger.error(`Failed to confirm booking ${booking.id}`, { error: error.message });

          // Compensate: refund payment and release seats
          await saga.compensateAll(booking, seatIds);

          await prisma.booking.updateMany({
               where: { id: booking.id, status: { in: ['PAYMENT_PENDING', 'CONFIRMING'] } },
               data: {
                    status: 'FAILED',
                    failureReason: `confirm_failed: ${error.message}`,
                    version: { increment: 1 },
               },
          });

          await forceReleaseSeatLocks(booking.scheduleId, seatIds, booking.fromSeq, booking.toSeq);

          try {
               const userInfo = await fetchUserForNotification(booking.userId);
               await bookingProducer.publishBookingFailed({
                    bookingId: booking.id,
                    userId: booking.userId,
                    email: userInfo.email,
                    firstName: userInfo.firstName,
                    scheduleId: booking.scheduleId,
                    reason: 'confirm_seats_failed',
               });
          } catch (err) {
               logger.error('Failed to publish BOOKING_FAILED after retries', { bookingId: booking.id, error: err.message });
          }
     }
};

// ─── Handle Payment Failure (Kafka consumer) ─────────────────────────────────

const handlePaymentFailure = async (paymentOrderId, reason) => {
     const booking = await prisma.booking.findUnique({
          where: { paymentOrderId },
          include: { seats: true },
     });

     if (!booking) {
          logger.warn(`No booking found for paymentOrderId: ${paymentOrderId}`);
          return;
     }

     // Idempotent
     if (booking.status === 'FAILED' || booking.status === 'CANCELLED' || booking.status === 'EXPIRED') {
          logger.info(`Booking ${booking.id} already in terminal state: ${booking.status}`);
          return;
     }

     if (booking.status !== 'PAYMENT_PENDING') {
          logger.warn(`Booking ${booking.id} in unexpected status: ${booking.status}`);
          return;
     }

     const seatIds = booking.seats.map(s => s.seatId).sort();

     // Atomically claim this booking before compensating
     try {
          await casUpdateBooking(booking.id, booking.version, {
               status: 'FAILED',
               failureReason: reason || 'payment_failed',
          });
     } catch (error) {
          if (error.code === 'STALE_STATE') {
               logger.info(`Booking ${booking.id} already handled by another process, skipping`);
               return;
          }
          throw error;
     }

     // Compensate: release held seats
     await saga.compensateHoldSeats(booking, seatIds);

     // Release Redis locks (segment-aware)
     await forceReleaseSeatLocks(booking.scheduleId, seatIds, booking.fromSeq, booking.toSeq);

     // Publish BOOKING_FAILED
     try {
          const userInfo = await fetchUserForNotification(booking.userId);
          await bookingProducer.publishBookingFailed({
               bookingId: booking.id,
               userId: booking.userId,
               email: userInfo.email,
               firstName: userInfo.firstName,
               scheduleId: booking.scheduleId,
               reason: reason || 'payment_failed',
          });
     } catch (err) {
          logger.error('Failed to publish BOOKING_FAILED after retries', { bookingId: booking.id, error: err.message });
     }

     logger.info(`Booking ${booking.id} failed: ${reason}`);
};

// ─── Cancel Booking ──────────────────────────────────────────────────────────

const cancelBooking = async (bookingId, userId, replacementPnr) => {
     const booking = await prisma.booking.findUnique({
          where: { id: bookingId },
          include: { seats: true, passengers: true },
     });

     if (!booking) {
          throw new NotFoundError('Booking not found');
     }

     if (booking.userId !== userId) {
          throw new NotFoundError('Booking not found');
     }

     if (booking.status === 'CONFIRMED' && !changes.beforeBoarding(booking)) {
          throw new ConflictError('Cancellation closes at boarding time');
     }
     if (replacementPnr !== undefined) {
          if (!changes.beforeBoarding(booking) || typeof replacementPnr !== 'string' || !/^\d{10}$/.test(replacementPnr)) {
               throw new BadRequestError('Enter the replacement PNR');
          }
     }
     if (!['CONFIRMED', 'PAYMENT_PENDING', 'SEATS_HELD'].includes(booking.status)) {
          throw new ConflictError(`Booking is already ${booking.status}`);
     }

     if (booking.status === 'PAYMENT_PENDING') {
          const payment = await paymentClient.getPaymentStatus(booking.paymentOrderId);
          if (payment.status !== 'CREATED' || payment.gatewayPaymentId) {
               throw new ConflictError('Payment is processing. Refresh before cancelling.');
          }
     }
     const seatIds = booking.seats.map(s => s.seatId).sort();
     let refundInitiated = false;

     // Atomically claim this booking — prevents race with payment webhook or expiry job
     try {
          const claim = { status: 'CANCELLING', failureReason: 'user_cancelled' };
          if (replacementPnr) {
               await prisma.$transaction(async tx => {
                    // Keep the replacement stable until we have claimed the original.
                    await tx.$queryRaw`SELECT id FROM bookings WHERE pnr = ${replacementPnr} AND "userId" = ${userId} FOR UPDATE`;
                    const replacement = await tx.booking.findFirst({
                         where: { pnr: replacementPnr, userId }, include: { passengers: true },
                    });
                    changes.checkReplacement(booking, replacement);
                    await casUpdateBooking(booking.id, booking.version, claim, tx);
               });
          } else {
               await casUpdateBooking(booking.id, booking.version, claim);
          }
     } catch (error) {
          if (error.code === 'STALE_STATE') {
               // Re-read to give user accurate error
               const fresh = await prisma.booking.findUnique({ where: { id: bookingId } });
               throw new ConflictError(
                    `Booking status changed to ${fresh?.status || 'unknown'} while cancelling. Please refresh.`
               );
          }
          throw error;
     }

     if (booking.status === 'CONFIRMED') {
          // Cancel confirmed booking: release seats + refund
          try {
               await inventoryClient.cancelBooking(booking.scheduleId, booking.id, booking.userId);
          } catch (error) {
               logger.error(`Failed to release seats in inventory for booking ${booking.id}`, {
                    error: error.message,
               });
               // Roll back from CANCELLING to CONFIRMED so the user can retry
               await prisma.booking.updateMany({
                    where: { id: booking.id, status: 'CANCELLING' },
                    data: {
                         status: 'CONFIRMED',
                         failureReason: null,
                         version: { increment: 1 },
                    },
               });
               throw error;
          }

          if (booking.paymentOrderId) {
               try {
                    const idempotencyKey = `${booking.id}-cancel-refund`;
                    await paymentClient.initiateRefund(
                         booking.paymentOrderId,
                         booking.totalAmount,
                         'user_cancelled',
                         idempotencyKey
                    );
                    refundInitiated = true;
               } catch (error) {
                    logger.error(`Failed to initiate refund for booking ${booking.id}`, {
                         error: error.message,
                    });
               }
          }
     } else if (['PAYMENT_PENDING', 'SEATS_HELD'].includes(booking.status)) {
          // Release held seats
          try {
               // --- SEGMENT BOOKING: Pass segment params for accurate release ---
               await inventoryClient.releaseSeats(booking.scheduleId, seatIds, booking.userId, booking.fromSeq, booking.toSeq);
          } catch (error) {
               logger.error(`Failed to release seats during cancel`, { error: error.message });
          }
     }

     // Final status (CANCELLING → CANCELLED)
     await prisma.booking.updateMany({
          where: { id: booking.id, status: 'CANCELLING' },
          data: {
               status: 'CANCELLED',
               version: { increment: 1 },
          },
     });

     // Release Redis locks (segment-aware)
     await forceReleaseSeatLocks(booking.scheduleId, seatIds, booking.fromSeq, booking.toSeq);

     // Publish BOOKING_CANCELLED
     try {
          const userInfo = await fetchUserForNotification(booking.userId);
          await bookingProducer.publishBookingCancelled({
               bookingId: booking.id,
               userId: booking.userId,
               email: userInfo.email,
               firstName: userInfo.firstName,
               scheduleId: booking.scheduleId,
               reason: 'user_cancelled',
               refundReviewRequired: booking.status === 'CONFIRMED' && !refundInitiated,
               refundAmount: refundInitiated ? booking.totalAmount : 0,
          });
     } catch (err) {
          logger.error('Failed to publish BOOKING_CANCELLED after retries', { bookingId: booking.id, error: err.message });
     }

     logger.info(`Booking ${booking.id} cancelled by user ${userId}`);

     return {
          bookingId: booking.id,
          status: 'CANCELLED',
          refundInitiated,
     };
};

// ─── Get Booking ─────────────────────────────────────────────────────────────

const getBooking = async (bookingId, userId) => {
     const booking = await prisma.booking.findUnique({
          where: { id: bookingId },
          include: {
               seats: { orderBy: { seatNumber: 'asc' } },
               changes: { orderBy: { createdAt: 'asc' } },
               passengers: true,
          },
     });

     if (!booking || booking.userId !== userId) {
          throw new NotFoundError('Booking not found');
     }

     const attempt = await prisma.idempotencyRecord.findUnique({
          where: { eventKey: 'booking:' + booking.idempotencyKey },
     });
     let payment = null;
     if (booking.paymentOrderId) {
          try {
               payment = await paymentClient.getPaymentStatus(booking.paymentOrderId);
          } catch (err) {
               logger.warn('Payment status temporarily unavailable', { bookingId });
          }
     }
     const canResume = booking.status === 'PAYMENT_PENDING' && booking.lockExpiresAt > new Date() &&
          payment?.status === 'CREATED' && !payment.gatewayPaymentId &&
          payment.bookingId === booking.id && payment.userId === userId && payment.amount === booking.totalAmount;
     return {
          serverTime: new Date(),
          journey: booking.journey || attempt?.response?.journey,
          receipt: payment && payment.bookingId === booking.id && payment.userId === userId &&
               ['CAPTURED', 'REFUND_INITIATED', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(payment.status) ? {
                    reference: payment.gatewayPaymentId, amount: payment.amount, currency: payment.currency,
                    refunds: (payment.refunds || []).map(({ amount, status, createdAt }) => ({ amount, status, createdAt })),
               } : null,
          paymentStatus: payment?.status || (booking.paymentOrderId ? 'UNKNOWN' : null),
          refundStatus: payment?.refunds?.[0]?.status ||
               (payment?.status === 'CAPTURED' && ['EXPIRED', 'FAILED', 'CANCELLED'].includes(booking.status) ? 'REVIEW_REQUIRED' : null),
          paymentOrder: canResume ? {
               gatewayOrderId: payment.gatewayOrderId, amount: payment.amount,
               currency: payment.currency, keyId: payment.keyId,
          } : null,
          id: booking.id,
          pnr: booking.pnr,
          changes: booking.changes,
          canChange: Boolean(changes.beforeBoarding(booking)),
          cancellationQuote: booking.status === 'CONFIRMED' && !changes.beforeBoarding(booking)
               ? null : cancellationQuote(booking, payment),
          status: booking.status,
          scheduleId: booking.scheduleId,
          trainId: booking.trainId,
          trainNumber: booking.trainNumber,
          trainName: booking.trainName,
          departureDate: booking.departureDate,
          totalAmount: booking.totalAmount,
          seatCount: booking.seatCount,
          fromStationId: booking.fromStationId,  // --- SEGMENT BOOKING
          toStationId: booking.toStationId,      // --- SEGMENT BOOKING
          fromSeq: booking.fromSeq,              // --- SEGMENT BOOKING
          toSeq: booking.toSeq,                  // --- SEGMENT BOOKING
          paymentOrderId: booking.paymentOrderId,
          lockExpiresAt: booking.lockExpiresAt,
          failureReason: booking.failureReason,
          seats: booking.seats.map(s => ({
               seatId: s.seatId,
               seatNumber: s.seatNumber,
               seatType: s.seatType,
               coachCode: s.coachCode, travelClass: s.travelClass, berthNumber: s.berthNumber,
               price: s.price, basePrice: s.basePrice, quota: s.quota,
          })),
          passengers: booking.passengers.map(p => ({
               id: p.id,
               name: p.name,
               age: p.age,
               gender: p.gender,
               seatId: p.seatId,
          })),
          createdAt: booking.createdAt,
          updatedAt: booking.updatedAt,
     };
};

// ─── Get User Bookings ───────────────────────────────────────────────────────

const getUserBookings = async (userId, { status, period, search, page = 1, limit = 10 } = {}) => {
     if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
          throw new BadRequestError('Invalid booking page');
     }
     const skip = (page - 1) * limit;
     const where = { userId };
     if (status === 'PENDING') where.status = { in: ['PENDING', 'SEATS_HELD', 'PAYMENT_PENDING', 'CONFIRMING'] };
     else if (status) {
          if (!['PAYMENT_PENDING','CONFIRMED','CANCELLED','FAILED','EXPIRED','CANCELLING','SEATS_HELD','CONFIRMING'].includes(status)) {
               throw new BadRequestError('Invalid status');
          }
          where.status = status;
     }
     if (period === 'upcoming') where.boardingAt = { gte: new Date() };
     if (period === 'past') where.boardingAt = { lt: new Date() };
     if (search) {
          if (typeof search !== 'string' || search.length > 100) throw new BadRequestError('Invalid search');
          const contains = search.trim();
          where.OR = [
               ...['id', 'pnr', 'trainName', 'trainNumber'].map(key => ({ [key]: { contains, mode: 'insensitive' } })),
               ...['from', 'to'].flatMap(stop => ['name', 'code'].map(field => ({
                    journey: { path: [stop, field], string_contains: contains, mode: 'insensitive' },
               }))),
          ];
     }

     const [bookings, total] = await Promise.all([
          prisma.booking.findMany({
               where,
               include: {
                    seats: { orderBy: { seatNumber: 'asc' } },
                    passengers: true,
               },
               orderBy: period ? [{ boardingAt: period === 'upcoming' ? 'asc' : 'desc' }, { id: 'asc' }]
                    : [{ createdAt: 'desc' }, { id: 'asc' }],
               skip,
               take: limit,
          }),
          prisma.booking.count({ where }),
     ]);

     return {
          bookings: bookings.map(b => ({
               id: b.id,
               pnr: b.pnr,
               journey: b.journey,
               status: b.status,
               scheduleId: b.scheduleId,
               trainNumber: b.trainNumber,
               trainName: b.trainName,
               departureDate: b.departureDate,
               totalAmount: b.totalAmount,
               seatCount: b.seatCount,
               fromStationId: b.fromStationId,  // --- SEGMENT BOOKING
               toStationId: b.toStationId,      // --- SEGMENT BOOKING
               fromSeq: b.fromSeq,              // --- SEGMENT BOOKING
               toSeq: b.toSeq,                  // --- SEGMENT BOOKING
               seats: b.seats.map(s => ({
                    seatId: s.seatId,
                    seatNumber: s.seatNumber,
                    seatType: s.seatType,
                    coachCode: s.coachCode, travelClass: s.travelClass, berthNumber: s.berthNumber,
                    price: s.price,
               })),
               passengers: b.passengers.map(p => ({
                    name: p.name,
                    age: p.age,
                    gender: p.gender,
               })),
               createdAt: b.createdAt,
          })),
          pagination: {
               page,
               limit,
               total,
               totalPages: Math.ceil(total / limit),
          },
     };
};

// ─── Verify Payment (client-side verification after Razorpay checkout) ───────

const verifyPayment = async (bookingId, userId, razorpayPaymentId, razorpaySignature) => {
     const booking = await prisma.booking.findUnique({
          where: { id: bookingId },
     });

     if (!booking || booking.userId !== userId) {
          throw new NotFoundError('Booking not found');
     }

     if (!booking.paymentOrderId) {
          throw new BadRequestError('Booking has no payment order');
     }

     if (booking.status === 'CONFIRMED') {
          return { bookingId: booking.id, status: 'CONFIRMED', message: 'Already confirmed' };
     }

     if (booking.status !== 'PAYMENT_PENDING') {
          throw new ConflictError(`Booking is in ${booking.status} status, cannot verify payment`);
     }

     // Call payment service to verify and capture
     const result = await paymentClient.verifyPayment(
          booking.paymentOrderId,
          razorpayPaymentId,
          razorpaySignature
     );

     logger.info(`Payment verified for booking ${bookingId}`, { result });

     return {
          bookingId: booking.id,
          paymentStatus: result.status,
     };
};

// ─── Handle Schedule Cancelled (Kafka consumer) ─────────────────────────────
// When a schedule is cancelled, all active bookings on that schedule must be
// failed/cancelled so users aren't left with stranded tickets.

const handleScheduleCancelled = async (scheduleId) => {
     if (!scheduleId) {
          logger.warn('handleScheduleCancelled called without scheduleId');
          return;
     }

     await prisma.waitEntry.updateMany({
          where: { scheduleId, status: 'WAITING' },
          data: { status: 'CLOSED', passenger: Prisma.DbNull },
     });
     const activeBookings = await prisma.booking.findMany({
          where: {
               scheduleId,
               status: { in: ['PENDING', 'SEATS_HELD', 'PAYMENT_PENDING', 'CONFIRMED'] },
          },
          include: { seats: true },
     });

     if (activeBookings.length === 0) {
          logger.info(`No active bookings to cancel for schedule ${scheduleId}`);
          return;
     }

     logger.info(`Cancelling ${activeBookings.length} active booking(s) due to schedule cancellation`, { scheduleId });

     for (const booking of activeBookings) {
          try {
               // CAS: claim ownership of this booking transition
               const claimed = await prisma.booking.updateMany({
                    where: {
                         id: booking.id,
                         version: booking.version,
                         status: { in: ['PENDING', 'SEATS_HELD', 'PAYMENT_PENDING', 'CONFIRMED'] },
                    },
                    data: {
                         status: 'CANCELLED',
                         failureReason: 'schedule_cancelled',
                         version: { increment: 1 },
                    },
               });

               if (claimed.count === 0) {
                    logger.info(`Booking ${booking.id} already handled, skipping schedule-cancel`);
                    continue;
               }

               const seatIds = booking.seats.map(s => s.seatId).sort();

               // Release Redis locks if any are still held
               await forceReleaseSeatLocks(booking.scheduleId, seatIds, booking.fromSeq, booking.toSeq);

               let refundInitiated = false;
               if (booking.status === 'CONFIRMED' && booking.paymentOrderId) {
                    try {
                         const idempotencyKey = `${booking.id}-schedule-cancel-refund`;
                         await paymentClient.initiateRefund(
                              booking.paymentOrderId,
                              booking.totalAmount,
                              'schedule_cancelled',
                              idempotencyKey
                         );
                         refundInitiated = true;
                    } catch (refundErr) {
                         await prisma.booking.updateMany({
                              where: { id: booking.id, status: 'CANCELLED' },
                              data: { failureReason: 'Schedule cancelled. Refund initiation needs review.' },
                         });
                         logger.error(`Failed to initiate refund for booking ${booking.id} during schedule cancellation`, {
                              error: refundErr.message,
                         });
                    }
               }

               // Publish BOOKING_CANCELLED event
               try {
                    const userInfo = await fetchUserForNotification(booking.userId);
                    await bookingProducer.publishBookingCancelled({
                         bookingId: booking.id,
                         userId: booking.userId,
                         email: userInfo.email,
                         firstName: userInfo.firstName,
                         scheduleId: booking.scheduleId,
                         reason: 'schedule_cancelled',
                         refundReviewRequired: booking.status === 'CONFIRMED' && !refundInitiated,
                         refundAmount: refundInitiated ? booking.totalAmount : 0,
                    });
               } catch (err) {
                    logger.error('Failed to publish BOOKING_CANCELLED for schedule cancellation', {
                         bookingId: booking.id,
                         error: err.message,
                    });
               }

               logger.info(`Booking ${booking.id} cancelled due to schedule cancellation`);
          } catch (error) {
               logger.error(`Failed to cancel booking ${booking.id} during schedule cancellation`, {
                    error: error.message,
               });
          }
     }
};

async function getByPnr(pnr, userId) {
     if (!/^\d{10}$/.test(pnr)) throw new BadRequestError('Enter a 10-digit TRIVIO PNR');
     const row = await prisma.booking.findFirst({ where: { pnr, userId }, select: { id: true } });
     if (!row) throw new NotFoundError('Booking not found');
     return getBooking(row.id, userId);
}

module.exports = {
     getByPnr,
     getJourney,
     createBooking,
     handlePaymentSuccess,
     handlePaymentFailure,
     handleScheduleCancelled,
     cancelBooking,
     getBooking,
     getUserBookings,
     verifyPayment,
};
