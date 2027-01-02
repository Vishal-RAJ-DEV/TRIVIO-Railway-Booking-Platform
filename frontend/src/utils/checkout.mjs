export function holdSeconds(booking, receivedAt, now) {
  const duration = Date.parse(booking.lockExpiresAt) - Date.parse(booking.serverTime);
  if (!Number.isFinite(duration) || !receivedAt) return 0;
  return Math.max(0, Math.ceil((duration - Math.max(0, now - receivedAt)) / 1000));
}

export function mayPay(booking, seconds) {
  return booking.status === 'PAYMENT_PENDING' && booking.paymentStatus === 'CREATED' &&
    seconds > 0 && !!booking.paymentOrder?.gatewayOrderId && !!booking.paymentOrder.keyId;
}

export function needsUpdate(booking) {
  return !['CONFIRMED', 'CANCELLED', 'FAILED', 'EXPIRED'].includes(booking.status) ||
    ['INITIATED', 'PROCESSING'].includes(booking.refundStatus);
}
