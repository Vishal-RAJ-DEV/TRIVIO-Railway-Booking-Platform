const prisma = require('../config/prisma');
const logger = require('../config/logger');
const { recordOutcome } = require('./paymentEvents');
const { getGateway } = require('./gateways/gateway.factory');
const { BadRequestError, NotFoundError, ConflictError } = require('../utils/error');
const { config } = require('../config');

// ─── Idempotency Helper ──────────────────────────────────────────────────────

const withIdempotency = async (key, fn) => {
     const existing = await prisma.idempotencyRecord.findUnique({ where: { eventKey: key } });
     if (existing) {
          logger.info(`Idempotent request detected: ${key}`);
          return existing.response;
     }

     const result = await fn();

     await prisma.idempotencyRecord.create({
          data: { eventKey: key, response: result },
     });

     return result;
};

// ─── Create Payment Order ────────────────────────────────────────────────────

const createPaymentOrder = async (bookingId, amount, userId, idempotencyKey) => {
     if (!bookingId || !amount || !userId || !idempotencyKey) {
          throw new BadRequestError('bookingId, amount, userId, and idempotencyKey are required');
     }

     if (amount <= 0) {
          throw new BadRequestError('Amount must be greater than 0');
     }

     return withIdempotency(`payment-order:${idempotencyKey}`, async () => {
          const gateway = getGateway();

          // Create order with gateway
          const gatewayResult = await gateway.createOrder(amount, 'INR', bookingId, {
               bookingId,
               userId,
          });

          // Create payment order record
          const paymentOrder = await prisma.paymentOrder.create({
               data: {
                    bookingId,
                    userId,
                    amount,
                    currency: 'INR',
                    status: 'CREATED',
                    idempotencyKey,
                    gatewayProvider: config.PAYMENT_GATEWAY,
                    gatewayOrderId: gatewayResult.gatewayOrderId,
               },
          });

          // Audit log
          await prisma.paymentAuditLog.create({
               data: {
                    paymentOrderId: paymentOrder.id,
                    action: 'ORDER_CREATED',
                    gatewayResponse: gatewayResult.rawResponse,
                    metadata: { bookingId, userId, amount },
               },
          });

          logger.info(`Payment order created: ${paymentOrder.id}`, {
               bookingId,
               gatewayOrderId: gatewayResult.gatewayOrderId,
          });

          return {
               paymentOrderId: paymentOrder.id,
               gatewayOrderId: gatewayResult.gatewayOrderId,
               amount: paymentOrder.amount,
               currency: paymentOrder.currency,
               status: paymentOrder.status,
               gatewayProvider: paymentOrder.gatewayProvider,
               keyId: config.RAZORPAY_KEY_ID,
          };
     });
};

// ─── Handle Webhook ──────────────────────────────────────────────────────────

const handleWebhook = async (rawBody, signature) => {
     const gateway = getGateway();

     // Verify signature
     const isValid = gateway.verifyWebhookSignature(rawBody, signature);

     if (!isValid) throw new BadRequestError('Invalid webhook signature', 'INVALID_SIGNATURE');
     const { event, payload } = JSON.parse(rawBody.toString('utf8'));
     if (['refund.created', 'refund.processed', 'refund.failed'].includes(event)) {
          return handleRefund(event, payload?.refund?.entity);
     }
     const entity = payload?.payment?.entity;
     if (!entity?.order_id || !entity.id) return { status: 'ignored' };
     const order = await prisma.paymentOrder.findUnique({ where: { gatewayOrderId: entity.order_id } });
     if (!order) throw new NotFoundError('Payment order not recorded yet');
     await prisma.paymentAuditLog.create({
          data: { paymentOrderId: order.id, action: 'WEBHOOK_' + event, gatewayResponse: payload },
     });
     if (['payment.captured', 'payment.authorized', 'payment.failed'].includes(event) &&
          (event !== 'payment.' + entity.status || entity.amount !== Math.round(order.amount * 100) ||
               entity.currency !== order.currency)) {
          throw new ConflictError('Provider payment does not match order');
     }
     if (event === 'payment.captured' || event === 'payment.authorized') {
          return applyPayment(order, entity);
     }
     if (event === 'payment.failed' && (!order.gatewayPaymentId || entity.id === order.gatewayPaymentId)) {
          await recordOutcome(order, 'FAILED', entity.id, entity.error_description || 'payment_failed');
          return { status: 'failed' };
     }
     return { status: 'ignored' };
};

const applyPayment = async (order, entity) => {
     if (!entity?.id || entity.order_id !== order.gatewayOrderId ||
          entity.amount !== Math.round(order.amount * 100) || entity.currency !== order.currency) {
          throw new ConflictError('Provider payment does not match order');
     }
     if (entity.status === 'authorized') {
          await prisma.paymentOrder.updateMany({
               where: { id: order.id, status: 'CREATED', gatewayPaymentId: null },
               data: { gatewayPaymentId: entity.id },
          });
          return { status: 'AUTHORIZED' };
     }
     if (entity.status === 'failed' && order.gatewayPaymentId === entity.id && order.status === 'CREATED') {
          const changed = await recordOutcome(order, 'FAILED', entity.id, entity.error_description || 'payment_failed');
          if (changed) return { paymentOrderId: order.id, status: 'FAILED' };
     }
     if (entity.status !== 'captured') throw new ConflictError('Payment capture pending');
     const changed = await recordOutcome(order, 'CAPTURED', entity.id);
     if (!changed) {
          const latest = await prisma.paymentOrder.findUnique({ where: { id: order.id } });
          if (!['CAPTURED', 'REFUND_INITIATED', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(latest.status) ||
               latest.gatewayPaymentId !== entity.id) {
               throw new ConflictError('Payment requires reconciliation');
          }
     }
     return { paymentOrderId: order.id, status: 'CAPTURED', gatewayPaymentId: entity.id };
};

const handleRefund = async (event, entity) => {
     if (!entity?.id) throw new BadRequestError('Missing refund details');
     return prisma.$transaction(async tx => {
          const refund = await tx.refund.findUnique({
               where: { gatewayRefundId: entity.id }, include: { paymentOrder: true },
          });
          if (!refund) throw new NotFoundError('Refund not recorded yet');
          const order = refund.paymentOrder;
          await tx.$queryRaw`SELECT id FROM payment_orders WHERE id = ${order.id} FOR UPDATE`;
          if (entity.payment_id !== order.gatewayPaymentId || entity.amount !== Math.round(refund.amount * 100)) {
               throw new ConflictError('Refund does not match order');
          }
          if (event === 'refund.created') return { status: refund.status };
          const status = event === 'refund.processed' ? 'COMPLETED' : 'FAILED';
          const updated = await tx.refund.updateMany({
               where: { id: refund.id, status: { in: ['INITIATED', 'PROCESSING'] } },
               data: { status },
          });
          if (!updated.count) return { status: refund.status };
          const rows = await tx.refund.findMany({ where: { paymentOrderId: order.id } });
          const total = rows.filter(r => r.status === 'COMPLETED').reduce((sum, r) => sum + Math.round(r.amount * 100), 0);
          const pending = rows.some(r => ['INITIATED', 'PROCESSING'].includes(r.status));
          const orderStatus = pending ? 'REFUND_INITIATED' : total >= Math.round(order.amount * 100)
               ? 'REFUNDED' : total ? 'PARTIALLY_REFUNDED' : 'CAPTURED';
          await tx.paymentOrder.update({
               where: { id: order.id }, data: { status: orderStatus, version: { increment: 1 } },
          });
          await tx.paymentAuditLog.create({
               data: { paymentOrderId: order.id, action: 'REFUND_' + status, metadata: { refundId: refund.id } },
          });
          return { status };
     });
};

const verifyAndCapturePayment = async (paymentOrderId, gatewayPaymentId, gatewaySignature) => {
     if (!paymentOrderId || !gatewayPaymentId || !gatewaySignature) throw new BadRequestError('Missing payment details');
     const order = await prisma.paymentOrder.findUnique({ where: { id: paymentOrderId } });
     if (!order) throw new NotFoundError('Payment order not found');
     const gateway = getGateway();
     if (!gateway.verifyPaymentSignature(order.gatewayOrderId, gatewayPaymentId, gatewaySignature)) {
          throw new BadRequestError('Invalid payment signature', 'INVALID_SIGNATURE');
     }
     if (order.status === 'CAPTURED' && gatewayPaymentId === order.gatewayPaymentId) {
          return { paymentOrderId, status: 'CAPTURED', gatewayPaymentId };
     }
     const { rawResponse } = await gateway.fetchPayment(gatewayPaymentId);
     if (rawResponse?.id !== gatewayPaymentId) throw new ConflictError('Payment identifier mismatch');
     return applyPayment(order, rawResponse);
};

// The provider response and a reconciliation poll can race. Serialize both with
// webhook completion so a late response cannot reopen a terminal refund.
const linkRefund = async (claim, gatewayRefundId, recovered = false) => {
     if (!gatewayRefundId) throw new ConflictError('Missing refund identifier');
     return prisma.$transaction(async tx => {
          const paymentOrderId = claim.paymentOrderId;
          await tx.$queryRaw`SELECT id FROM payment_orders WHERE id = ${paymentOrderId} FOR UPDATE`;
          const current = await tx.refund.findUnique({ where: { id: claim.id } });
          if (!current || current.paymentOrderId !== paymentOrderId) throw new NotFoundError('Refund not found');
          if (current.gatewayRefundId === gatewayRefundId) return current;
          if (current.gatewayRefundId || current.status !== 'PROCESSING') {
               throw new ConflictError('Refund identifier mismatch');
          }
          const refund = await tx.refund.update({
               where: { id: claim.id }, data: { gatewayRefundId, status: 'INITIATED' },
          });
          await tx.paymentOrder.update({ where: { id: paymentOrderId },
               data: { status: 'REFUND_INITIATED', version: { increment: 1 } } });
          await tx.paymentAuditLog.create({ data: {
               paymentOrderId, action: recovered ? 'REFUND_RECOVERED' : 'REFUND_INITIATED',
               metadata: { refundId: claim.id, amount: current.amount, reason: current.reason, gatewayRefundId },
          } });
          return refund;
     });
};

const initiateRefund = async (paymentOrderId, amount, reason, idempotencyKey) => {
     if (!paymentOrderId || !amount || !idempotencyKey) {
          throw new BadRequestError('paymentOrderId, amount, and idempotencyKey are required');
     }

     const paise = Math.round(amount * 100);
     if (!Number.isFinite(amount) || paise <= 0 || paise / 100 !== amount) throw new BadRequestError('Invalid refund amount');
     return withIdempotency(`refund:${idempotencyKey}`, async () => {
          // Reserve the amount before contacting the provider. Concurrent requests share the same order lock.
          const { paymentOrder, claim } = await prisma.$transaction(async tx => {
               await tx.$queryRaw`SELECT id FROM payment_orders WHERE id = ${paymentOrderId} FOR UPDATE`;
               const paymentOrder = await tx.paymentOrder.findUnique({
                    where: { id: paymentOrderId }, include: { refunds: true },
               });
               if (!paymentOrder) throw new NotFoundError('Payment order not found');
               const prior = paymentOrder.refunds.find(r => r.idempotencyKey === idempotencyKey);
               if (prior) {
                    if (prior.amount !== amount || !prior.gatewayRefundId) throw new ConflictError('Refund awaiting reconciliation');
                    return { paymentOrder, claim: prior };
               }
               if (!paymentOrder.gatewayPaymentId || !['CAPTURED', 'PARTIALLY_REFUNDED', 'REFUND_INITIATED'].includes(paymentOrder.status)) {
                    throw new ConflictError('Payment is not refundable');
               }
               const reserved = paymentOrder.refunds.filter(r => r.status !== 'FAILED')
                    .reduce((sum, r) => sum + Math.round(r.amount * 100), 0);
               if (reserved + paise > Math.round(paymentOrder.amount * 100)) throw new BadRequestError('Refund exceeds remaining fare');
               const claim = await tx.refund.create({ data: {
                    paymentOrderId, amount, reason: reason || null, status: 'PROCESSING', idempotencyKey,
               } });
               return { paymentOrder, claim };
          });
          if (claim.gatewayRefundId) return {
               refundId: claim.id, paymentOrderId, status: claim.status, amount, gatewayRefundId: claim.gatewayRefundId,
          };
          let gatewayResult;
          try {
               gatewayResult = await getGateway().initiateRefund(paymentOrder.gatewayPaymentId, amount, idempotencyKey);
          } catch (error) {
               // A timeout may have succeeded remotely. Only release an explicitly rejected reservation.
               if (error.code === 'REFUND_REJECTED') await prisma.refund.deleteMany({
                    where: { id: claim.id, gatewayRefundId: null, status: 'PROCESSING' },
               });
               throw error;
          }
          const refund = await linkRefund(claim, gatewayResult.gatewayRefundId);
          logger.info(`Refund initiated: ${refund.id}`, {
               paymentOrderId: paymentOrder.id,
               amount,
               gatewayRefundId: gatewayResult.gatewayRefundId,
          });

          return {
               refundId: refund.id,
               paymentOrderId: paymentOrder.id,
               status: refund.status,
               amount: refund.amount,
               gatewayRefundId: gatewayResult.gatewayRefundId,
          };
     });
};

// ─── Get Payment Order ───────────────────────────────────────────────────────

const getPaymentOrder = async (paymentOrderId) => {
     const paymentOrder = await prisma.paymentOrder.findUnique({
          where: { id: paymentOrderId },
          select: {
               id: true, status: true, userId: true, bookingId: true, amount: true, currency: true,
               gatewayOrderId: true, gatewayPaymentId: true,
               refunds: { orderBy: { createdAt: 'desc' }, select: { status: true, amount: true } },
          },
     });

     if (!paymentOrder) {
          throw new NotFoundError('Payment order not found');
     }

     return {
          ...paymentOrder, keyId: config.RAZORPAY_KEY_ID,
          status: paymentOrder.status === 'CREATED' && paymentOrder.gatewayPaymentId ? 'AUTHORIZED' : paymentOrder.status,
     };
};

module.exports = {
     applyPayment,
     handleRefund,
     linkRefund,
     createPaymentOrder,
     handleWebhook,
     verifyAndCapturePayment,
     initiateRefund,
     getPaymentOrder,
};
