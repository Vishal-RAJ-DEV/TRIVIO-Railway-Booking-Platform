let scriptPromise;

export function loadRazorpayScript() {
  if (window.Razorpay) return Promise.resolve(true);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-razorpay-sdk]');
    if (existing) {
      existing.addEventListener('load', () => resolve(true), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Razorpay SDK')), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.dataset.razorpaySdk = 'true';
    script.onload = () => resolve(true);
    script.onerror = () => {
      script.remove();
      scriptPromise = null;
      reject(new Error('Failed to load Razorpay SDK'));
    };
    document.body.appendChild(script);
  });

  return scriptPromise;
}

export function openRazorpayCheckout({ keyId, orderId, amount, currency, bookingDescription, user, onSuccess, onDismiss, onFailure }) {
  if (!window.Razorpay) throw new Error('Razorpay SDK is not loaded');
  const options = {
    key: keyId,
    amount,
    currency: currency || 'INR',
    order_id: orderId,
    retry: { enabled: false },
    name: 'TRIVIO',
    description: bookingDescription || 'Train Ticket Booking',
    prefill: {
      name: user ? (user.firstName || '') + ' ' + (user.lastName || '') : '',
      email: user?.email || '',
    },
    theme: { color: '#F4512C' },
    handler: (response) => onSuccess(response),
    modal: { ondismiss: onDismiss },
  };

  const razorpay = new window.Razorpay(options);
  razorpay.on('payment.failed', onFailure);
  razorpay.open();
  return razorpay;
}
