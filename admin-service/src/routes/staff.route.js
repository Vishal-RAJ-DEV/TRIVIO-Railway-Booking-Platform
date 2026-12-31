const router = require('express').Router();
const { internalAuth } = require('../middlewares/internalAuth.middleware');
const asyncHandler = require('../utils/asyncHandler');
const { pageOf, searchFields } = require('../../../shared/utils/staff');
const prisma = require('../config/prisma');
const { BadRequestError } = require('../utils/error');

const operations = require('../services/operations.service');
router.use(internalAuth);

router.get('/running/:id', asyncHandler(async (req, res) => {
     res.json({ success: true, data: await operations.read(req.params.id) });
}));
router.post('/running/:id', asyncHandler(async (req, res) => {
     res.json({ success: true, data: await operations.publish(req.params.id, req.body || {}) });
}));
router.post('/recurrence/:id', asyncHandler(async (req, res) => {
     res.json({ success: true, data: await operations.preview(req.params.id, req.body || {}) });
}));
router.post('/actions', asyncHandler(async (req, res) => {
     const { actorId, role, action, target, reason } = req.body;
     const data = await prisma.staffAction.create({ data: { actorId, role, action, target, reason } });
     res.json({ success: true, data });
}));

router.put('/actions/:id', asyncHandler(async (req, res) => {
     const { statusCode, target } = req.body;
     if (!Number.isInteger(statusCode)) throw new BadRequestError('Status required');
     const outcome = statusCode === 403 ? 'DENIED' : statusCode >= 500 ? 'REVIEW' :
          statusCode >= 400 ? 'FAILED' : 'SUCCEEDED';
     await prisma.staffAction.updateMany({
          where: { id: req.params.id, outcome: 'PENDING' },
          data: { statusCode, outcome, ...(target && { target }) },
     });
     res.json({ success: true });
}));

router.get('/actions', asyncHandler(async (req, res) => {
     const where = searchFields(req.query, ['actorId', 'target', 'action', 'reason']);
     if (req.query.outcome) where.outcome = req.query.outcome;
     if (req.query.notesFor) Object.assign(where, {
          action: 'BOOKING_NOTE', target: req.query.notesFor, outcome: 'SUCCEEDED',
     });
     res.json({ success: true, data: await pageOf(prisma.staffAction, where, req.query) });
}));
module.exports = router;
