const { timetable } = require('../../../shared/utils/timetable');
const { BadRequestError, ConflictError } = require('../utils/error');

const validatePassengers = (seatIds, passengers) => {
     if (seatIds.length > 6 || new Set(seatIds).size !== seatIds.length ||
          seatIds.some(id => typeof id !== 'string' || !id.trim())) {
          throw new BadRequestError('Select up to six distinct seats');
     }
     return passengers.map(p => {
          if (typeof p?.name !== 'string' || !p.name.trim() || p.name.trim().length > 100 ||
               !Number.isInteger(p.age) || p.age < 1 || p.age > 120 ||
               !['MALE', 'FEMALE', 'OTHER'].includes(p.gender)) {
               throw new BadRequestError('Check passenger name, age and gender');
          }
          return { name: p.name.trim(), age: p.age, gender: p.gender };
     });
};

// Schedules store the origin date. Route times are local Indian railway times.
// A midnight rollover can occur between stops or during a station halt.
const resolveJourney = (schedule, fromStationId, toStationId, now = Date.now()) => {
     const { stops, ...train } = schedule;
     if (schedule.status !== 'ACTIVE') throw new ConflictError('Schedule is not active');
     const start = stops.findIndex(s => s.stationId === fromStationId);
     const end = stops.findIndex(s => s.stationId === toStationId);
     if (start < 0 || end <= start) throw new BadRequestError('Select valid boarding and destination stations in route order');

     let route;
     try {
          route = timetable(stops.slice(0, end + 1), schedule.departureDate);
     } catch {
          throw new ConflictError('Incomplete train timetable');
     }
     const boardingAt = route[start].boardingAt;
     const arrivalAt = route[end].arrivalAt;
     if (!route[0].boardingAt || !boardingAt || !arrivalAt) throw new ConflictError('Incomplete train timetable');
     if (Date.parse(boardingAt) <= now) throw new ConflictError('Boarding time has passed', 'DEPARTED');
     return { ...train, from: stops[start], to: stops[end], boardingAt, arrivalAt };
};

module.exports = { resolveJourney, validatePassengers };
