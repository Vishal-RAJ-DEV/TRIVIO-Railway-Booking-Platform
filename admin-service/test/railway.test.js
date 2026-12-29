const test = require('node:test');
const assert = require('node:assert/strict');
const { stations, trains, departureDates } = require('../prisma/railway.data');

test('departure window starts tomorrow in India and spans 14 days across year end', () => {
     const dates = departureDates(new Date('2026-12-30T18:30:00Z'));
     assert.equal(dates[0], '2027-01-01');
     assert.equal(dates.at(-1), '2027-01-14');
     assert.equal(new Set(dates).size, 14);
     assert.equal(departureDates(new Date('2028-02-28T10:00:00Z'))[0], '2028-02-29');
});

test('station and train identifiers are unique', () => {
     assert.equal(new Set(stations.map(s => s.code)).size, stations.length);
     assert.equal(new Set(stations.map(s => s.name)).size, stations.length);
     assert.equal(new Set(trains.map(t => t.trainNumber)).size, trains.length);
});

for (const { trainNumber, stops, seats } of trains) {
     test(trainNumber + ' has ordered, distinct stops and a complete demo coach', () => {
          assert.ok(stops.length >= 4);
          assert.equal(stops[0].arrivalTime, null);
          assert.equal(stops.at(-1).departureTime, null);
          assert.equal(new Set(stops.map(s => s.code)).size, stops.length);
          stops.forEach((stop, i) => {
               assert.ok(stations.some(s => s.code === stop.code));
               assert.equal(stop.sequenceNumber, i + 1);
               if (i > 0) {
                    assert.ok(stop.distanceFromOrigin > stops[i - 1].distanceFromOrigin);
                    assert.match(stop.arrivalTime, /^([01]\d|2[0-3]):[0-5]\d$/);
               }
               if (i < stops.length - 1) assert.match(stop.departureTime, /^([01]\d|2[0-3]):[0-5]\d$/);
          });
          assert.equal(seats.length, 72);
          assert.equal(new Set(seats.map(s => s.seatNumber)).size, 72);
          assert.ok(seats.every(s => s.price > 0));
     });
}
