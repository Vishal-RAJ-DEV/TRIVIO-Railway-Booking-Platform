const { test } = require('node:test');
const assert = require('node:assert/strict');
const { coachTrain } = require('../prisma/railway.data');
const { buildSeats } = require('../src/services/coach.service');
const { summarize } = require('../../search-service/src/services/departures');

test('coach-local berth numbers restart without repeating train-wide numbers', () => {
     const seats = buildSeats(coachTrain.coaches);
     assert.equal(seats.length, 270);
     assert.equal(new Set(seats.map(s => s.seatNumber)).size, 270);
     assert.deepEqual(seats.filter(s => s.berthNumber === 1).map(s => s.coachCode), ['S1', 'B1', 'B2', 'A1']);
     const ac = seats.filter(s => s.travelClass === '2A');
     assert.equal(ac.length, 54);
     assert.ok(ac.every(s => s.price === 1850 && s.seatType !== 'MIDDLE'));
     assert.equal(ac.at(-1).seatType, 'SIDE_UPPER');
});

test('invalid and ambiguous coach plans fail before train creation', () => {
     const sample = coachTrain.coaches[0];
     for (const change of [{ price: -1 }, { price: 1.2 }, { coachCode: '1*' }, { bays: 0 },
          { travelClass: 'UNKNOWN' }, { bays: 11 }, { bays: 2.5 }]) {
          assert.throws(() => buildSeats([{ ...sample, ...change }]));
     }
     assert.throws(() => buildSeats([]));
     assert.throws(() => buildSeats([sample, { ...sample, coachCode: ' s1 ' }]));
     assert.throws(() => buildSeats([sample, { ...sample, coachCode: 'S2', price: 900 }]));
});

test('search reports class availability and keeps sold-out classes without a purchasable fare', () => {
     const date = '2027-01-01';
     const schedule = { scheduleId: 'fixture' };
     const rows = [['3A', 5, 1250], ['3A', 2, 1250], ['SL', 0, null]].map(([travelClass, available, minFare]) =>
          ({ ...schedule, status: 'ACTIVE', travelClass, available, minFare }));
     const result = summarize({ dates: [date], date }, [{ date, schedule }], rows);
     assert.equal(result.days[0].available, 7);
     assert.deepEqual(result.trains[0].classes, [
          { travelClass: '3A', available: 7, minFare: 1250 },
          { travelClass: 'SL', available: 0, minFare: null },
     ]);
});
