const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveJourney, validatePassengers } = require('../src/services/journey.service');
const schedule = {
     status: 'ACTIVE', departureDate: '2026-12-31',
     stops: [
          { stationId: 'A', sequenceNumber: 1, departure: '16:30' },
          { stationId: 'B', sequenceNumber: 2, arrival: '23:58', departure: '00:02' },
          { stationId: 'C', sequenceNumber: 3, arrival: '05:30' },
     ],
};
test('same-day booking uses boarding time in India, not UTC midnight', () => {
     const journey = resolveJourney(schedule, 'A', 'C', Date.parse('2026-12-31T10:59Z'));
     assert.equal(journey.boardingAt, '2026-12-31T11:00:00.000Z');
     assert.equal(journey.arrivalAt, '2027-01-01T00:00:00.000Z');
     assert.throws(() => resolveJourney(schedule, 'A', 'C', Date.parse(journey.boardingAt)), /passed/);
});
test('midnight at intermediate station shifts the boarding date', () => {
     const journey = resolveJourney(schedule, 'B', 'C', Date.parse('2026-12-31T18:30Z'));
     assert.equal(journey.boardingAt, '2026-12-31T18:32:00.000Z');
});
test('reject missing, reversed, identical and cancelled journeys', () => {
     for (const [from, to] of [['B', 'A'], ['A', 'A'], ['D', 'C'], ['A', null]]) {
          assert.throws(() => resolveJourney(schedule, from, to, 0));
     }
     assert.throws(() => resolveJourney({ ...schedule, status: 'CANCELLED' }, 'A', 'C', 0));
});
test('enforce seat and traveler rules on the server', () => {
     const p = { name: ' Test ', age: 21, gender: 'OTHER' };
     assert.equal(validatePassengers(['A'], [p])[0].name, 'Test');
     assert.throws(() => validatePassengers(['A', 'A'], [p, p]));
     assert.throws(() => validatePassengers('1234567'.split(''), Array(7).fill(p)));
     for (const bad of [{ name: ' ' }, { age: 0 }, { age: 2.5 }, { gender: 'X' }]) {
          assert.throws(() => validatePassengers(['A'], [{ ...p, ...bad }]));
     }
});
