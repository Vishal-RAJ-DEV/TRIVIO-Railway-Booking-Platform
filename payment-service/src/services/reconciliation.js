const prisma = require('../config/prisma');
const logger = require('../config/logger');
const { getGateway } = require('./gateways/gateway.factory');
const { applyPayment, handleRefund } = require('./payment.service');

// Query the provider only. Never create a charge or issue a second refund on a timeout.
async function reconcileOrder(order, gateway) {
     if (order.status === 'REFUND_INITIATED') {
          for (const refund of order.refunds) {
               if (!refund.gatewayRefundId || !['INITIATED', 'PROCESSING'].includes(refund.status)) continue;
               const { rawResponse } = await gateway.fetchRefund(order.gatewayPaymentId, refund.gatewayRefundId);
               if (rawResponse.id !== refund.gatewayRefundId) throw new Error('Refund identifier mismatch');
               if (['processed', 'failed'].includes(rawResponse.status)) {
                    await handleRefund('refund.' + rawResponse.status, rawResponse);
               }
          }
          return;
     }

     const payments = await gateway.fetchOrderPayments(order.gatewayOrderId);
     const captures = payments.filter(item => item.status === 'captured');
     if (captures.length > 1) throw new Error('Multiple captures require review');
     const entity = captures[0] || payments.find(item => item.status === 'authorized');
     if (entity) return applyPayment(order, entity);

     // Only a failure of the previously authorized attempt closes the pending order.
     // An unrelated failed attempt may still be followed by a successful checkout.
     if (order.status === 'CREATED' && order.gatewayPaymentId) {
          const failed = payments.find(item => item.id === order.gatewayPaymentId && item.status === 'failed');
          if (failed) return applyPayment(order, failed);
     }
}

let running = false;
let cursor;
async function reconcilePayments() {
     if (running) return;
     running = true;
     try {
          const gateway = getGateway();
          const orders = await prisma.paymentOrder.findMany({
               where: {
                    gatewayOrderId: { not: null },
                    updatedAt: { lt: new Date(Date.now() - 60000) },
                    OR: [
                         { status: 'REFUND_INITIATED' },
                         { status: { in: ['CREATED', 'FAILED'] }, createdAt: { gte: new Date(Date.now() - 7 * 86400000) } },
                    ],
                    ...(cursor ? { id: { gt: cursor } } : {}),
               },
               include: { refunds: true }, orderBy: { id: 'asc' }, take: 20,
          });
          for (const order of orders) {
               try {
                    await reconcileOrder(order, gateway);
               } catch (error) {
                    logger.warn('Payment reconciliation needs retry', { paymentOrderId: order.id, error: error.message });
               }
          }
          cursor = orders.length === 20 ? orders.at(-1).id : undefined;
     } catch (error) {
          logger.error('Payment reconciliation scan failed', { error: error.message });
     } finally {
          running = false;
     }
}

module.exports = { reconcileOrder, reconcilePayments };
