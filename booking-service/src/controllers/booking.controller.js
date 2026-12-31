const asyncHandler = require('../utils/asyncHandler');
const { BadRequestError } = require('../utils/error');
const bookingService = require('../services/booking.service');

const standby = require('../services/standby.service');

const alerts = require('../services/alert.service');
exports.alerts = asyncHandler(async (req, res) => {
     res.set('Cache-Control', 'no-store').json({ success: true, data: await alerts.list(req.user.id, req.query) });
});
exports.markRead = asyncHandler(async (req, res) => {
     res.json({ success: true, data: await alerts.markRead(req.user.id, req.params.id) });
});

exports.lookupPnr = asyncHandler(async (req, res) => {
     const data = await bookingService.getByPnr(req.params.pnr, req.user.id);
     res.json({ success: true, data });
});

exports.joinStandby = asyncHandler(async (req, res) => {
     const data = await standby.join(req.user.id, req.body || {});
     res.status(201).json({ success: true, data });
});

exports.leaveStandby = asyncHandler(async (req, res) => {
     await standby.leave(req.user.id, req.params.id);
     res.json({ success: true });
});

exports.listStandby = asyncHandler(async (req, res) => {
     const data = await standby.list(req.user.id);
     res.json({ success: true, data });
});

exports.createBooking = asyncHandler(async (req, res) => {
     const userId = req.user.id;
     const { scheduleId, seatIds, passengers, idempotencyKey, fromStationId, toStationId, fromSeq, toSeq } = req.body; // --- SEGMENT BOOKING: added segment params

     if (!scheduleId || !seatIds || !passengers || !idempotencyKey) {
          throw new BadRequestError('scheduleId, seatIds, passengers, and idempotencyKey are required');
     }

     // --- SEGMENT BOOKING: Pass segment params to service ---
     const result = await bookingService.createBooking(
          userId, scheduleId, seatIds, passengers, idempotencyKey,
          fromStationId, toStationId, fromSeq, toSeq, null, req.body.senior === true
     );

     res.status(201).json({ success: true, data: result });
});

exports.getBooking = asyncHandler(async (req, res) => {
     const userId = req.user.id;
     const { bookingId } = req.params;

     const result = await bookingService.getBooking(bookingId, userId);

     res.status(200).json({ success: true, data: result });
});

exports.getUserBookings = asyncHandler(async (req, res) => {
     const userId = req.user.id;
     const { status, page, limit, period, search } = req.query;

     const result = await bookingService.getUserBookings(userId, {
          status, period, search,
          page: page ? parseInt(page, 10) : 1,
          limit: limit ? parseInt(limit, 10) : 10,
     });

     res.status(200).json({ success: true, data: result });
});

exports.verifyPayment = asyncHandler(async (req, res) => {
     const userId = req.user.id;
     const { bookingId } = req.params;
     const { razorpayPaymentId, razorpaySignature } = req.body;

     if (!razorpayPaymentId || !razorpaySignature) {
          throw new BadRequestError('razorpayPaymentId and razorpaySignature are required');
     }

     const result = await bookingService.verifyPayment(bookingId, userId, razorpayPaymentId, razorpaySignature);

     res.status(200).json({ success: true, data: result });
});

exports.cancelPassenger = asyncHandler(async (req, res) => {
     const { bookingId, passengerId } = req.params;
     const data = await require('../services/ticketChanges').cancelPassenger(bookingId, req.user.id, passengerId);
     res.json({ success: true, data });
});

exports.cancelBooking = asyncHandler(async (req, res) => {
     const userId = req.user.id;
     const { bookingId } = req.params;

     const result = await bookingService.cancelBooking(bookingId, userId, req.body?.replacementPnr);

     res.status(200).json({
          success: true,
          message: 'Booking cancelled successfully',
          data: result,
     });
});

exports.getJourney = asyncHandler(async (req, res) => {
     const { from, to } = req.query;
     const data = await bookingService.getJourney(req.params.scheduleId, from, to);
     res.json({ success: true, data });
});
