const prisma = require('../config/prisma');
const { getGateway } = require('./gateways/gateway.factory');
const { initiateRefund } = require('./payment.service');
const { ConflictError, NotFoundError } = require('../utils/error');
const { pageOf, searchFields } = require('../../../shared/utils/staff');

const fields = {
     id: true, bookingId: true, amount: true, currency: true, status: true, createdAt: true, updatedAt: true,
     gatewayPaymentId: true, gatewayOrderId: true,
     refunds: {
          orderBy: { createdAt: 'desc' },
          select: { id: true, amount: true, status: true, createdAt: true, gatewayRefundId: true },
     },
};

async function list(query) {
     const where = searchFields(query, ['bookingId', 'gatewayOrderId', 'gatewayPaymentId', 'id']);
     if (query.refunds === 'true') {
          where.AND = [{ OR: [{ refunds: { some: {} } }, { status: 'CAPTURED' }] }];
     }
     if (query.status) where.status = query.status;
     return pageOf(prisma.paymentOrder, where, query, { select: fields });
}

async function details(id) {
     const order = await prisma.paymentOrder.findUnique({
          where: { id }, select: { ...fields, auditLogs: {
               select: { action: true, createdAt: true }, orderBy: { createdAt: 'asc' },
          } },
     });
     if (!order) throw new NotFoundError('Payment order not found');
     return order;
}

// The gateway supplies a fresh booking-service snapshot, never client-provided amounts.
async function retry(booking) {
     const order = await details(booking.paymentOrderId);
     if (booking.status !== 'CANCELLED' || booking.id !== order.bookingId ||
          order.amount !== booking.totalAmount || order.status !== 'CAPTURED' ||
          !order.gatewayPaymentId || order.refunds.some(row => row.status !== 'FAILED')) {
          throw new ConflictError('Only a fully paid cancellation without an active refund is eligible');
     }
     const gateway = getGateway();
     const { rawResponse } = await gateway.fetchPayment(order.gatewayPaymentId);
     const refunds = await gateway.listPaymentRefunds(order.gatewayPaymentId);
     if (rawResponse.id !== order.gatewayPaymentId || rawResponse.order_id !== order.gatewayOrderId ||
          rawResponse.status !== 'captured' || rawResponse.amount_refunded !== 0 ||
          rawResponse.currency !== order.currency || rawResponse.amount !== Math.round(order.amount * 100) ||
          refunds.count !== order.refunds.length || refunds.items.length !== refunds.count ||
          refunds.items.some(item => item.status !== 'failed' || !order.refunds.some(row => row.gatewayRefundId === item.id))) {
          throw new ConflictError('Provider records require reconciliation before retry');
     }

     const schedule = booking.failureReason?.toLowerCase().startsWith('schedule');
     const key = order.refunds.length ? 'staff-retry-' + order.refunds[0].id :
          booking.id + (schedule ? '-schedule-cancel-refund' : '-cancel-refund');
     const eventKey = 'staff-claim:' + key;
     try {
          await prisma.idempotencyRecord.create({ data: { eventKey, response: { orderId: order.id } } });
     } catch (err) {
          if (err.code === 'P2002') throw new ConflictError('Retry already submitted. Check refund history.');
          throw err;
     }
     // Retain the claim on timeouts. Only an explicit rejection permits another attempt.
     try {
          return await initiateRefund(order.id, order.amount, schedule ? 'schedule_cancelled' : 'user_cancelled', key);
     } catch (err) {
          if (err.code === 'REFUND_REJECTED') await prisma.idempotencyRecord.delete({ where: { eventKey } });
          throw err;
     }
}

module.exports = { list, details, retry };
