const { snapshot } = require('../../../shared/utils/requestLog');
const { getCircuitBreakerStatus, stationStats } = require('../services/proxy');
const router = require('express').Router();
const { staffEndpoint: staff } = require('../middlewares/admin.middleware');
const { ForbiddenError, ConflictError } = require('../utils/error');
const { protectedId, staffUser, payments } = require('../services/staff.service');

const ok = data => ({ success: true, data });
router.get('/diagnostics', staff('audit.read', () => ok({
     uptime: Math.floor(process.uptime()), routes: snapshot(), circuits: getCircuitBreakerStatus(), stations: stationStats(),
})));
router.get('/access', staff(null, ({ role, permissions }) => ({ success: true, isAdmin: true, role, permissions })));

router.get('/help', staff('notes.write', ({ call, req }) => call('USER', '/staff/help', { params: req.query })));
router.post('/help/:id', staff('notes.write', ({ call, req, target }) =>
     call('USER', '/staff/help/' + target, { method: 'POST', data: { reply: req.body.reply } }), 'ANSWER_REQUEST'));

router.get('/users', staff('users.read', async ({ call, req }) => {
     const page = (await call('USER', '/staff/users', { params: req.query })).data;
     return ok({ ...page, items: page.items.map(staffUser) });
}));
router.get('/users/:id', staff('users.read', async ({ call, target }) =>
     ok(staffUser((await call('USER', '/staff/users/' + target)).data))));

for (const operation of ['role', 'suspend', 'restore', 'revoke']) {
     router.post('/users/:id/' + operation, staff('users.manage', async ({ req, call, actorId, target }) => {
          if (target === actorId || protectedId(target)) throw new ForbiddenError('Protected account');
          return call('USER', '/staff/users/' + target, {
               method: 'POST', data: { operation, role: req.body.role },
          });
     }, 'USER_' + operation.toUpperCase()));
}

router.get('/bookings', staff('bookings.read', ({ call, req }) =>
     call('BOOKING', '/staff/bookings', { params: req.query })));
router.get('/bookings/:id', staff('bookings.read', async ({ call, target }) => {
     const booking = (await call('BOOKING', '/staff/bookings/' + target)).data;
     const payment = booking.paymentOrderId
          ? (await call('PAYMENT', '/staff/payments/' + booking.paymentOrderId)).data : null;
     const notes = (await call('ADMIN', '/staff/actions', { params: { notesFor: target } })).data.items;
     return ok({ ...booking, notes, payment: payment && {
          status: payment.status, refunds: payment.refunds.map(({ status, amount }) => ({ status, amount })),
          events: payment.auditLogs,
     } });
}));
router.post('/bookings/:id/notes', staff('notes.write', async ({ call, target }) => {
     await call('BOOKING', '/staff/bookings/' + target);
     return ok({ id: target });
}, 'BOOKING_NOTE'));

router.get('/payments', staff('payments.read', async ({ call, req }) => ok(await payments(call, req.query))));
router.get('/summary', staff('payments.read', ({ call }) => call('PAYMENT', '/staff/summary')));
router.post('/refunds/:id/retry', staff('refunds.retry', async ({ call, target }) => {
     const order = (await call('PAYMENT', '/staff/payments/' + target)).data;
     const booking = (await call('BOOKING', '/staff/bookings/' + order.bookingId)).data;
     if (booking.paymentOrderId !== target || booking.status !== 'CANCELLED') {
          throw new ConflictError('Booking is not eligible for a refund retry');
     }
     return call('PAYMENT', '/staff/retry', { method: 'POST', data: booking });
}, 'REFUND_RETRY'));

router.get('/audit', staff('audit.read', ({ call, req }) =>
     call('ADMIN', '/staff/actions', { params: { search: req.query.search, outcome: req.query.outcome, page: req.query.page } })));

const operations = 'railway.manage';
router.get('/analytics', staff(operations, ({ call }) => call('BOOKING', '/staff/analytics')));
router.post('/recurrence/:id', staff(operations, ({ call, target, req }) =>
     call('ADMIN', '/staff/recurrence/' + target, { method: 'POST', data: req.body })));
router.post('/running/:id', staff(operations, ({ call, target, req }) =>
     call('ADMIN', '/staff/running/' + target, { method: 'POST', data: req.body }), 'PUBLISH_RUNNING_STATUS'));
for (const [path, action] of [
     ['/stations/station', 'CREATE_STATION'], ['/trains/train', 'CREATE_TRAIN'],
     ['/trains/route', 'CREATE_ROUTE'], ['/schedules/schedule', 'CREATE_SCHEDULE'],
]) {
     if (action !== 'CREATE_ROUTE') {
          router.get(path, staff(operations, ({ call, req }) => call('ADMIN', path, { params: req.query })));
     }
     router.post(path, staff(operations, ({ call, req }) => call('ADMIN', path, {
          method: 'POST', data: req.body,
     }), action));
}
router.get('/trains/train/:id', staff(operations, ({ call, target }) => call('ADMIN', '/trains/train/' + target)));
router.get('/schedules/:id/impact', staff(operations, async ({ call, target }) => {
     const [impact, inventory] = await Promise.all([
          call('BOOKING', '/staff/impact/' + target),
          call('INVENTORY', '/schedules/' + target + '/availability').catch(() => null),
     ]);
     return ok({ impact: impact.data, inventory: inventory?.data || null });
}));
router.put('/schedules/schedule/:id', staff(operations, async ({ call, target, req }) => {
     const impact = (await call('BOOKING', '/staff/impact/' + target)).data;
     if (impact.some(row => ['CONFIRMING', 'CANCELLING'].includes(row.status))) {
          throw new ConflictError('A booking is changing state. Refresh the preview before cancelling.');
     }
     const affected = impact.filter(row => ['CONFIRMED', 'PAYMENT_PENDING', 'SEATS_HELD', 'CONFIRMING', 'PENDING'].includes(row.status))
          .reduce((count, row) => count + row.bookings, 0);
     if (req.body.affected !== affected) throw new ConflictError('Refresh the cancellation preview before continuing');
     return call('ADMIN', '/schedules/schedule/' + target, { method: 'PUT', data: {} });
}, 'CANCEL_SCHEDULE'));
module.exports = router;
