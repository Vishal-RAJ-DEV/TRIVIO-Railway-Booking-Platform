const { test } = require('node:test');
const assert = require('node:assert/strict');
const { getBookingCancelledTemplate } = require('../src/templates');

test('cancellation email distinguishes an unresolved refund from an unpaid booking', () => {
     const data = { bookingId: 'test', firstName: 'Test', reason: 'user_cancelled', refundAmount: 0 };
     assert.match(getBookingCancelledTemplate(data), /No refund is applicable/);
     const message = getBookingCancelledTemplate({ ...data, refundReviewRequired: true });
     assert.match(message, /refund needs review/);
     assert.doesNotMatch(message, /No refund is applicable/);
     assert.match(getBookingCancelledTemplate({ ...data, refundAmount: 385 }), /₹385/);
});
