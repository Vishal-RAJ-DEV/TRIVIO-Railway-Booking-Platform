const { test } = require('node:test');
const assert = require('node:assert/strict');
const { legFare } = require('../../inventory-service/src/services/fare.service');
const { cancellationQuote } = require('../src/services/cancellationQuote');

test('demo fares use the distance between the two selected stops', () => {
     assert.equal(legFare('99007', 550, 0, 465, 1384), 185);
     assert.equal(legFare('99007', 1250, 465, 731, 1384), 240);
     assert.equal(legFare('99007', 1850, 0, 1384, 1384), 1850);
     assert.equal(legFare('99007', null, 0, 465, 1384), null);
     assert.equal(legFare('12952', 2450, 0, 465, 1384), 2450);
     for (const bad of [[null, 10, 100], [2, 1, 100], [0, 101, 100], [0, 20, 0]]) {
          assert.throws(() => legFare('99007', 500, ...bad));
     }
});

test('cancellation quote distinguishes unpaid holds, captured tickets and terminal bookings', () => {
     const hold = { status: 'PAYMENT_PENDING', totalAmount: 185 };
     assert.equal(cancellationQuote(hold, { status: 'CREATED' }).refund, 0);
     assert.equal(cancellationQuote(hold, { status: 'AUTHORIZED' }), null);
     assert.equal(cancellationQuote(hold, { status: 'CREATED', gatewayPaymentId: 'pay' }), null);
     assert.deepEqual(cancellationQuote({ ...hold, status: 'CONFIRMED' }),
          { fee: 0, refund: 185, currency: 'INR', policy: 'FULL_REFUND' });
     assert.equal(cancellationQuote({ ...hold, status: 'CANCELLED' }), null);
});
