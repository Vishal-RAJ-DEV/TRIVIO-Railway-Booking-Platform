const prisma = require('../config/prisma');
const producer = require('../kafka/producer/payment.producer');
const logger = require('../config/logger');

// An indexed audit row acts as a durable delivery marker. A crash after sending
// may redeliver the event, so the booking consumer must tolerate duplicates.
let publishing = false;
const flushEvents = async () => {
     if (publishing) return;
     publishing = true;
     try {
          const rows = await prisma.paymentAuditLog.findMany({
               where: { action: 'EVENT_PENDING' }, orderBy: { createdAt: 'asc' }, take: 50,
          });
          for (const row of rows) {
               const { status, bookingId, gatewayPaymentId, amount, reason } = row.metadata;
               try {
                    if (status === 'CAPTURED') {
                         await producer.publishPaymentSuccess(row.paymentOrderId, bookingId, gatewayPaymentId, amount);
                    } else {
                         await producer.publishPaymentFailed(row.paymentOrderId, bookingId, reason);
                    }
                    await prisma.paymentAuditLog.update({ where: { id: row.id }, data: { action: 'EVENT_SENT' } });
               } catch (err) {
                    logger.warn('Payment delivery pending retry', { paymentOrderId: row.paymentOrderId, error: err.message });
               }
          }
     } catch (err) {
          logger.error('Payment event scan failed', { error: err.message });
     } finally {
          publishing = false;
     }
};

const recordOutcome = async (order, status, gatewayPaymentId, reason = null) => {
     const changed = await prisma.$transaction(async tx => {
          const result = await tx.paymentOrder.updateMany({
               // A failed checkout attempt can precede a verified capture on the same order.
               where: { id: order.id, status: status === 'CAPTURED' ? { in: ['CREATED', 'FAILED'] } : 'CREATED' },
               data: { status, gatewayPaymentId, failureReason: reason, version: { increment: 1 } },
          });
          if (!result.count) return false;
          await tx.paymentAuditLog.create({
               data: {
                    paymentOrderId: order.id, action: 'EVENT_PENDING',
                    metadata: { bookingId: order.bookingId, status, amount: order.amount, gatewayPaymentId, reason },
               },
          });
          return true;
     });
     if (changed) void flushEvents();
     return changed;
};

module.exports = { recordOutcome, flushEvents };
