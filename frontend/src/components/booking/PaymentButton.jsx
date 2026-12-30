import { useEffect, useState } from 'react';
import { useAuthStore } from '../../store/auth.store';
import { bookingApi } from '../../api/booking.api';
import { loadRazorpayScript, openRazorpayCheckout } from '../../utils/razorpay';
import { holdSeconds, mayPay } from '../../utils/checkout.mjs';
import { formatCurrency } from '../../utils/format';
import Button from '../ui/Button';

export default function PaymentButton({ booking, receivedAt, refresh }) {
  const user = useAuthStore(s => s.user);
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const marker = 'trivio.verifying.' + booking.id;
  const [submitted, setSubmitted] = useState(() => !!sessionStorage.getItem(marker));
  const seconds = holdSeconds(booking, receivedAt, now);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const pay = async () => {
    setBusy(true);
    setMessage('');
    try {
      await loadRazorpayScript();
      const { data } = await bookingApi.getById(booking.id);
      const checkedAt = Date.now();
      if (!mayPay(data, holdSeconds(data, checkedAt, checkedAt)) || data.totalAmount !== booking.totalAmount) {
        refresh();
        setBusy(false);
        return;
      }
      const order = data.paymentOrder;
      openRazorpayCheckout({
        keyId: order.keyId, orderId: order.gatewayOrderId,
        amount: Math.round(order.amount * 100), currency: order.currency,
        bookingDescription: data.trainName, user,
        onSuccess: async response => {
          setSubmitted(true);
          sessionStorage.setItem(marker, '1');
          try {
            await bookingApi.verifyPayment(data.id, {
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            });
          } catch {
            setMessage('Verification is delayed. Check the status before paying again.');
          } finally {
            setBusy(false);
            refresh();
          }
        },
        onDismiss: () => {
          setMessage('Checkout closed. We will check your payment status.');
          setBusy(false);
          refresh();
        },
        onFailure: () => {
          setMessage('Payment attempt failed. Checking the order status.');
          setBusy(false);
          refresh();
        },
      });
    } catch (err) {
      setMessage(err.message);
      setBusy(false);
      refresh();
    }
  };

  const processing = submitted || ['AUTHORIZED', 'CAPTURED'].includes(booking.paymentStatus);
  return (
    <div className="card mb-4">
      {processing ? <p role="status">Checking your payment. Please do not pay again.</p> :
        <p role="timer" aria-live="off">{seconds ? 'Hold remaining ' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') : 'Hold ended. Check the latest booking status.'}</p>}
      <span className="sr-only" role="status">{!processing && seconds <= 60 &&
        (seconds ? 'Less than a minute remains on your hold.' : 'Hold ended. Check the latest booking status.')}</span>
      {!submitted && mayPay(booking, seconds) && (
        <Button className="mt-3 w-full" loading={busy} onClick={pay}>Continue to pay {formatCurrency(booking.totalAmount)}</Button>
      )}
      {message && <p role="status" className="mt-2 text-sm">{message}</p>}
    </div>
  );
}
