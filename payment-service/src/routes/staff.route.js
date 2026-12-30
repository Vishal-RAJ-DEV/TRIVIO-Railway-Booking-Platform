const router = require('express').Router();
const { internalAuth } = require('../middlewares/internalAuth.middleware');
const asyncHandler = require('../utils/asyncHandler');
const service = require('../services/staff.service');
const prisma = require('../config/prisma');

router.use(internalAuth);
const handle = fn => asyncHandler(async (req, res) => res.json({ success: true, data: await fn(req) }));
router.get('/payments', handle(req => service.list(req.query)));
router.get('/payments/:id', handle(req => service.details(req.params.id)));
router.post('/retry', handle(req => service.retry(req.body)));
router.get('/summary', handle(async () => ({
     failedRefunds: await prisma.refund.count({ where: { status: 'FAILED' } }),
     pendingRefunds: await prisma.refund.count({ where: { status: { in: ['INITIATED', 'PROCESSING'] } } }),
     pendingEvents: await prisma.paymentAuditLog.count({ where: { action: 'EVENT_PENDING' } }),
})));
module.exports = router;
