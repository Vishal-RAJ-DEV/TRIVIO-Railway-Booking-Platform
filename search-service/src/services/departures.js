const { timetable, railwayDate, shiftDate } = require('../../../shared/utils/timetable');
const { BadRequestError } = require('../utils/error');

function criteria(from, to, date, today = railwayDate()) {
     const valid = value => typeof value === 'string' && /^[a-z0-9]{1,10}$/i.test(value);
     if (!valid(from) || !valid(to) || from.toUpperCase() === to.toUpperCase()) {
          throw new BadRequestError('Choose two different station codes');
     }
     if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
          !Number.isFinite(Date.parse(date)) || shiftDate(date, 0) !== date || date < today) {
          throw new BadRequestError('Choose a valid boarding date from today onwards');
     }
     const start = shiftDate(date, -3) < today ? today : shiftDate(date, -3);
     const dates = Array.from({ length: 7 }, (_, i) => shiftDate(start, i));
     return { from: from.toUpperCase(), to: to.toUpperCase(), date, dates };
}

function departures(train, query, now = Date.now()) {
     const { trainId, trainName, trainNumber } = train;
     const stops = train.route.map(stop => ({
          stationId: stop.stationId, code: stop.stationCode, name: stop.stationName,
          arrival: stop.arrivalTime, departure: stop.departureTime,
          sequenceNumber: stop.sequenceNumber, distanceFromOrigin: stop.distanceFromOrigin,
     })).sort((a, b) => a.sequenceNumber - b.sequenceNumber);
     const start = stops.findIndex(stop => stop.code === query.from);
     const end = stops.findIndex(stop => stop.code === query.to);
     if (start < 0 || end <= start) return [];

     const result = [];
     for (const { scheduleId, departureDate, status } of train.schedules || []) {
          if (status !== 'ACTIVE') continue;
          const origin = new Date(departureDate).toISOString().slice(0, 10);
          if (origin > query.dates.at(-1) || origin < shiftDate(query.dates[0], -2 * stops.length)) continue;
          const route = timetable(stops, origin);
          const from = route[start];
          const to = route[end];
          const boarding = Date.parse(from.boardingAt);
          const arrival = Date.parse(to.arrivalAt);
          if (!(arrival > boarding && boarding > now)) continue;
          const date = railwayDate(boarding);
          if (!query.dates.includes(date)) continue;
          result.push({
               trainId, trainName, trainNumber, from, to, date, route,
               schedule: { scheduleId, departureDate: origin, status },
               duration: (arrival - boarding) / 60000, dayChange: to.arrivalDay - from.departureDay,
               distance: to.distanceFromOrigin - from.distanceFromOrigin,
          });
     }
     return result;
}

function summarizeClasses(rows) {
     const classes = new Map();
     for (const { travelClass, available, minFare } of rows) {
          if (!travelClass) continue;
          const item = classes.get(travelClass) || { travelClass, available: 0, minFare: null };
          item.available += available;
          if (minFare != null) item.minFare = Math.min(item.minFare ?? Infinity, minFare);
          classes.set(travelClass, item);
     }
     return [...classes.values()].sort((a, b) => (a.minFare ?? Infinity) - (b.minFare ?? Infinity));
}

function summarize(query, trips, rows) {
     const groups = new Map();
     for (const row of rows) {
          if (!groups.has(row.scheduleId)) groups.set(row.scheduleId, []);
          groups.get(row.scheduleId).push(row);
     }
     const days = query.dates.map(date => ({ date, count: 0, available: 0, minFare: null }));
     const trains = [];
     for (const trip of trips) {
          const berths = groups.get(trip.schedule.scheduleId) || [];
          if (berths.some(row => row.status !== 'ACTIVE')) continue;
          const available = berths.length ? berths.reduce((sum, row) => sum + row.available, 0) : null;
          const prices = berths.filter(row => row.minFare != null).map(row => row.minFare);
          const minFare = prices.length ? Math.min(...prices) : null;
          const day = days.find(item => item.date === trip.date);
          day.count++;
          if (available == null) day.available = null;
          else if (day.available != null) day.available += available;
          if (minFare != null) day.minFare = Math.min(day.minFare ?? Infinity, minFare);
          if (trip.date === query.date) trains.push({ ...trip, available, minFare, berths, classes: summarizeClasses(berths) });
     }
     return { days, trains };
}

module.exports = { criteria, departures, summarize };
