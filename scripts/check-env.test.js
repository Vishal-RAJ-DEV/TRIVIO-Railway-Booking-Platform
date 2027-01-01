const test = require('node:test');
const assert = require('node:assert/strict');
const { check } = require('./check-env');

test('configuration diagnostics identify mismatches without printing credentials', () => {
     const fixture = {
          'api-gateway': { BOOKING_SERVICE_URL: 'http://localhost:4003', JWT_ACCESS_SECRET: 'gateway-value' },
          'user-service': { JWT_ACCESS_SECRET: 'other-value', GOOGLE_CLIENT_ID: 'server-id' },
          'payment-service': { RAZORPAY_KEY_ID: 'rzp_live_example' },
          'search-service': { ES_RECREATE_INDICES: 'true' },
          frontend: { VITE_GOOGLE_CLIENT_ID: 'browser-id' },
     };
     const read = name => fixture[name] || {};
     const errors = check(read, true);
     for (const field of ['api-gateway/BOOKING_SERVICE_URL', 'user-service/JWT_ACCESS_SECRET',
          'frontend/VITE_GOOGLE_CLIENT_ID', 'payment-service/RAZORPAY_KEY_ID', 'search-service/ES_RECREATE_INDICES']) {
          assert.ok(errors.includes(field));
     }
     assert.ok(!errors.includes('notification-service/INTERNAL_SERVICE_KEY'));
     assert.doesNotMatch(errors.join(','), /gateway-value|other-value|rzp_live_example/);
     assert.ok(!check(read, false).includes('frontend/VITE_GOOGLE_CLIENT_ID'));
});
