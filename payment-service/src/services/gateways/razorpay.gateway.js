const Razorpay = require('razorpay');
const crypto = require('crypto');
const BaseGateway = require('./base.gateway');
const logger = require('../../config/logger');
const { BadRequestError } = require('../../utils/error');

function refundReceipt(key) {
     return crypto.createHash('sha256').update(key).digest('hex').slice(0, 40);
}

function verifySignature(secret, body, signature) {
     if (!secret || typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)) return false;
     if (!Buffer.isBuffer(body) && typeof body !== 'string') return false;
     const expected = crypto.createHmac('sha256', secret).update(body).digest();
     return crypto.timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

class RazorpayGateway extends BaseGateway {
     constructor(keyId, keySecret, webhookSecret) {
          super('razorpay');
          this.keyId = keyId;
          this.keySecret = keySecret;
          this.webhookSecret = webhookSecret;
          this.client = new Razorpay({
               key_id: keyId,
               key_secret: keySecret,
          });
     }

     async createOrder(amount, currency, receipt, notes = {}) {
          const amountInPaise = Math.round(amount * 100);

          let order;
          try {
               order = await this.client.orders.create({
                    amount: amountInPaise,
                    currency,
                    receipt,
                    notes,
               });
          } catch (err) {
               // Razorpay SDK throws plain objects, not Error instances
               const description = err?.error?.description || err?.message || JSON.stringify(err);
               logger.error(`Razorpay createOrder failed: ${description}`);
               throw new BadRequestError(`Payment gateway error: ${description}`, 'PAYMENT_GATEWAY_ERROR');
          }

          logger.info(`Razorpay order created: ${order.id}`, { receipt, amount });

          return {
               gatewayOrderId: order.id,
               amount: order.amount / 100,
               currency: order.currency,
               receipt: order.receipt,
               rawResponse: order,
          };
     }

     verifyPaymentSignature(orderId, paymentId, signature) {
          return verifySignature(this.keySecret, `${orderId}|${paymentId}`, signature);
     }

     verifyWebhookSignature(rawBody, signature) {
          return verifySignature(this.webhookSecret, rawBody, signature);
     }

     async fetchOrderPayments(orderId) {
          const result = await this.client.orders.fetchPayments(orderId);
          return result.items;
     }

     async listPaymentRefunds(paymentId) {
          return this.client.payments.fetchMultipleRefund(paymentId);
     }

     // A create timeout can leave a local reservation without a provider ID.
     // Never infer the refund by amount alone or issue another refund here.
     async findRefundByReceipt(paymentId, key, amount, currency) {
          const receipt = refundReceipt(key);
          const count = 100;
          let match;
          for (let skip = 0; skip < 1000; skip += count) {
               const page = await this.client.payments.fetchMultipleRefund(paymentId, { count, skip });
               if (!Array.isArray(page?.items) || page.count !== page.items.length || page.count > count) {
                    throw new Error('Incomplete refund history');
               }
               for (const row of page.items) {
                    if (row.receipt !== receipt) continue;
                    if (match || !row.id || row.payment_id !== paymentId || row.currency !== currency ||
                         row.amount !== Math.round(amount * 100) || !['pending', 'processed', 'failed'].includes(row.status)) {
                         throw new Error('Refund receipt requires review');
                    }
                    match = row;
               }
               if (page.count < count) return match;
          }
          throw new Error('Refund history exceeds automatic review limit');
     }

     async fetchPayment(paymentId) {
          const payment = await this.client.payments.fetch(paymentId);

          return {
               status: payment.status,
               amount: payment.amount / 100,
               method: payment.method,
               rawResponse: payment,
          };
     }

     async initiateRefund(paymentId, amount, idempotencyKey) {
          const amountInPaise = Math.round(amount * 100);
          const receipt = refundReceipt(idempotencyKey);

          let refund;
          try {
               refund = await this.client.payments.refund(paymentId, {
                    amount: amountInPaise,
                    speed: 'normal',
                    receipt,
               });
          } catch (error) {
               if (error.statusCode === 400) {
                    throw new BadRequestError('Refund rejected by Razorpay. Review the payment before retrying.', 'REFUND_REJECTED');
               }
               throw error;
          }

          logger.info(`Razorpay refund initiated: ${refund.id}`, { paymentId, amount });

          return {
               gatewayRefundId: refund.id,
               status: refund.status,
               amount: refund.amount / 100,
               rawResponse: refund,
          };
     }

     async fetchRefund(paymentId, refundId) {
          const refund = await this.client.payments.fetchRefund(paymentId, refundId);

          return {
               status: refund.status,
               amount: refund.amount / 100,
               rawResponse: refund,
          };
     }
}

module.exports = RazorpayGateway;
