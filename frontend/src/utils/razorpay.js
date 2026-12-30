let scriptPromise;

export function loadRazorpayScript() {
  if (window.Razorpay) return Promise.resolve(true);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-razorpay-sdk]');
    const script = existing || document.createElement('script');
    const cleanup = () => {
      clearTimeout(timer);
      script.removeEventListener('load', loaded);
      script.removeEventListener('error', failed);
      scriptPromise = null;
    };
    const failed = () => {
      cleanup();
      script.remove();
      reject(new Error('Payment checkout could not load. Check your connection and try again.'));
    };
    const loaded = () => {
      if (!window.Razorpay) return failed();
      cleanup();
      resolve(true);
    };
    const timer = setTimeout(failed, 20000);
    script.addEventListener('load', loaded);
    script.addEventListener('error', failed);
    if (existing) return;
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.dataset.razorpaySdk = 'true';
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
