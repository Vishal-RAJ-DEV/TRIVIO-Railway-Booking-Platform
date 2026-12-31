function cancellationQuote(booking, payment) {
     if (booking.status === 'CONFIRMED') {
          return { fee: 0, refund: booking.totalAmount, currency: 'INR', policy: 'FULL_REFUND' };
     }
     if (booking.status === 'PAYMENT_PENDING' && payment?.status === 'CREATED' && !payment.gatewayPaymentId) {
          return { fee: 0, refund: 0, currency: 'INR', policy: 'UNPAID' };
     }
     return null;
}

module.exports = { cancellationQuote };
