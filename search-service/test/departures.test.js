const test = require('node:test');
const assert = require('node:assert/strict');
const { criteria, departures, summarize } = require('../src/services/departures');

const today = '2026-12-31';
const query = criteria('b', 'C', '2027-01-01', today);
const train = {
     route: [
          { stationCode: 'A', sequenceNumber: 1, departureTime: '21:15', distanceFromOrigin: 0 },
          { stationCode: 'B', sequenceNumber: 2, arrivalTime: '23:59', departureTime: '00:05', distanceFromOrigin: 200 },
          { stationCode: 'C', sequenceNumber: 3, arrivalTime: '01:15', distanceFromOrigin: 260 },
     ],
     schedules: [{ scheduleId: 'one', departureDate: today, status: 'ACTIVE' }],
};

test('boarding across midnight uses the local day and original schedule', () => {
     const [trip] = departures(train, query, 0);
     assert.equal(trip.duration, 70);
     assert.equal(trip.distance, 60);
     assert.equal(trip.from.arrivalDay, 0);
     assert.equal(trip.from.departureDay, 1);
     assert.equal(trip.date, query.date);
     assert.equal(trip.schedule.departureDate, today);
     assert.deepEqual(departures(train, query, Date.parse(trip.from.boardingAt)), []);
     assert.deepEqual(departures(train, { ...query, from: 'C', to: 'B' }, 0), []);
});

test('distinguish missing, sold out, unknown, cancelled and available departures', () => {
     const trips = departures(train, query, 0);
     const summary = rows => summarize(query, trips, rows);
     const row = { scheduleId: 'one', status: 'ACTIVE', available: 0, minFare: null };
     assert.equal(summary([]).days[0].count, 0);
     assert.equal(summary([]).days[1].available, null);
     assert.equal(summary([row]).trains[0].available, 0);
     assert.equal(summary([{ ...row, status: 'CANCELLED' }]).trains.length, 0);
     const result = summary([{ ...row, available: 2, minFare: 300 }, { ...row, available: 1, minFare: 200 }]);
     assert.equal(result.days[1].available, 3);
     assert.equal(result.trains[0].minFare, 200);
});

test('rejects invalid dates, past dates and identical stops', () => {
     for (const date of ['2027-02-29', '2026-12-30', 'not a date']) {
          assert.throws(() => criteria('a', 'b', date, today));
     }
     assert.throws(() => criteria('a', 'A', today, today));
});
