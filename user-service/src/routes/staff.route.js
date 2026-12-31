const router = require('express').Router();
const { internalAuth } = require('../middlewares/internalAuth.middleware');
const asyncHandler = require('../utils/asyncHandler');
const staff = require('../services/staff.service');

router.use(internalAuth);
const handle = fn => asyncHandler(async (req, res) => res.json({ success: true, data: await fn(req) }));
const help = require('../services/help.service');
router.get('/help', handle(req => help.list(null, req.query)));
router.post('/help/:id', handle(req => help.answer(req.params.id, req.body.reply)));
router.get('/identity/:id', handle(req => staff.identity(req.params.id)));
router.get('/users', handle(req => staff.listUsers(req.query)));
router.get('/users/:id', handle(req => staff.getUser(req.params.id)));
router.post('/users/:id', handle(req => staff.changeAccess(req.params.id, req.body.operation, req.body.role)));
module.exports = router;
