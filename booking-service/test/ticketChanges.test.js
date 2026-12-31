const { test } = require('node:test');
const assert = require('node:assert/strict');

for (const file of ['../src/config/prisma', '../src/config/logger', '../src/services/inventoryClient', '../src/services/paymentClient']) {
     const id = require.resolve(file);
     require.cache[id] = { id, loaded: true, exports: {} };
}
const { fare, reserveQuota, checkReplacement, beforeBoarding } = require('../src/services/ticketChanges');

test('demo fares apply only to eligible declared ages in the requested quota', () => {
     const quote = (age, senior = true, train = '99007') => fare({ price: 421 }, { age }, train, senior);
     assert.equal(quote(59).price, 421);
     assert.equal(quote(60).price, 378.9);
     assert.equal(quote(75, false).quota, 'GENERAL');
     assert.throws(() => quote(65, true, '12345'), /demo train/);
});

test('a departure has four concessions shared across all active groups', async () => {
     let locked = false;
     const tx = { $executeRaw: async () => { locked = true; }, bookingSeat: { count: async query => {
          assert.ok(locked);
          assert.equal(query.where.booking.scheduleId, 'departure');
          return 3;
     } } };
     const seat = { quota: 'SENIOR' };
     await reserveQuota(tx, 'departure', [seat, { quota: 'GENERAL' }]);
     await assert.rejects(reserveQuota(tx, 'departure', [seat, seat]), /unavailable/);
});

test('a replacement requires the same account, route and passengers before boarding', () => {
     const original = { userId: 'a', scheduleId: 'old', createdAt: 1, status: 'CONFIRMED', boardingAt: new Date(Date.now() + 60000),
          fromStationId: 'a', toStationId: 'b', passengers: [{ name: 'Ada', age: 25, gender: 'OTHER' }] };
     const next = { ...original, scheduleId: 'new', createdAt: 2 };
     assert.doesNotThrow(() => checkReplacement(original, next));
     for (const invalid of [{ userId: 'b' }, { toStationId: 'c' }, { passengers: [] }, { boardingAt: new Date(0) },
          { status: 'PAYMENT_PENDING' }, { createdAt: 0 }, { scheduleId: 'old' }]) {
          assert.throws(() => checkReplacement(original, { ...next, ...invalid }), /newer trip/);
     }
     assert.equal(beforeBoarding({ ...original, boardingAt: new Date(0) }), false);
});
