import test from 'node:test';
import assert from 'node:assert/strict';
import { holdSeconds, mayPay, needsUpdate } from '../src/utils/checkout.mjs';

const pending = {
  status: 'PAYMENT_PENDING', serverTime: '2027-01-01T03:00:00Z', lockExpiresAt: '2027-01-01T03:01:00Z',
  paymentStatus: 'CREATED', paymentOrder: { gatewayOrderId: 'ord', keyId: 'test' },
};

test('server hold remains accurate despite client clock skew', () => {
  assert.equal(holdSeconds(pending, 1000, 11000), 50);
  assert.equal(holdSeconds(pending, 1000, 81000), 0);
  assert.equal(holdSeconds({}, 1000, 11000), 0);
});
test('only an unpaid live order can resume', () => {
  assert.ok(mayPay(pending, 20));
  assert.ok(!mayPay(pending, 0));
  for (const paymentStatus of ['AUTHORIZED', 'CAPTURED', 'FAILED', 'UNKNOWN']) {
    assert.ok(!mayPay({ ...pending, paymentStatus }, 20));
  }
  assert.ok(!mayPay({ ...pending, status: 'EXPIRED' }, 20));
});
test('refund progress remains visible after cancellation', () => {
  assert.ok(needsUpdate({ status: 'CANCELLED', refundStatus: 'INITIATED' }));
  assert.ok(!needsUpdate({ status: 'CANCELLED', refundStatus: 'FAILED' }));
  assert.ok(needsUpdate({ status: 'CONFIRMING' }));
});
