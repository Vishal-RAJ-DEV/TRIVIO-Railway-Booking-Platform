const router = require('express').Router();
const { config } = require('../config');
const { ForbiddenError, NotFoundError } = require('../utils/error');
const asyncHandler = require('../utils/asyncHandler');
const { pageOf, searchFields } = require('../../../shared/utils/staff');
const prisma = require('../config/prisma');

router.use((req, res, next) => {
     if (!config.INTERNAL_SERVICE_KEY || req.get('x-internal-service-key') !== config.INTERNAL_SERVICE_KEY) {
          throw new ForbiddenError('Internal request required');
     }
     next();
});

const fields = {
     id: true, pnr: true, userId: true, scheduleId: true, trainName: true, trainNumber: true, status: true,
     seatCount: true, totalAmount: true, createdAt: true, updatedAt: true, paymentOrderId: true,
     boardingAt: true, departureDate: true, journey: true,
};

router.get('/bookings', asyncHandler(async (req, res) => {
     const where = searchFields(req.query, ['id', 'pnr', 'trainNumber', 'trainName', 'userId']);
     if (req.query.userId) where.userId = req.query.userId;
     if (req.query.status) where.status = req.query.status;
     const data = await pageOf(prisma.booking, where, req.query, { select: fields });
     res.json({ success: true, data });
}));

router.get('/bookings/:id', asyncHandler(async (req, res) => {
     const data = await prisma.booking.findUnique({
          where: { id: req.params.id },
          select: {
               ...fields, failureReason: true,
               seats: { select: { seatNumber: true, seatType: true, coachCode: true, travelClass: true, berthNumber: true } },
               sagaLog: { orderBy: { createdAt: 'asc' }, select: { step: true, status: true, createdAt: true } },
          },
     });
     if (!data) throw new NotFoundError('Booking not found');
     res.json({ success: true, data });
}));

router.get('/impact/:id', asyncHandler(async (req, res) => {
     const rows = await prisma.booking.groupBy({
          by: ['status'], where: { scheduleId: req.params.id }, _count: { _all: true },
          _sum: { seatCount: true, totalAmount: true },
     });
     const data = rows.map(row => ({
          status: row.status, bookings: row._count._all, seats: row._sum.seatCount, amount: row._sum.totalAmount,
     }));
     res.json({ success: true, data });
}));

router.post('/states', asyncHandler(async (req, res) => {
     const data = await prisma.booking.findMany({
          where: { id: { in: req.body.ids } }, select: { id: true, status: true, paymentOrderId: true },
     });
     res.json({ success: true, data });
}));
module.exports = router;
