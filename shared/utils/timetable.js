const DAY_MS = 86400000;
const railwayDate = (time = Date.now()) => new Date(time + 330 * 60000).toISOString().slice(0, 10);
const shiftDate = (date, days) => new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);

// Route clocks are in IST, ordered by the train's progress, including station halts.
// Offsets are relative to the train's origin date, not the passenger's boarding date.
const timetable = (stops, originDate) => {
     const date = new Date(originDate).toISOString().slice(0, 10);
     let day = 0;
     let previous = -1;
     const instant = time => {
          if (!time) return null;
          if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new RangeError('Invalid route clock');
          const stamp = Date.parse(date + 'T' + time + ':00+05:30');
          if (stamp < previous) day++;
          previous = stamp;
          return new Date(stamp + day * DAY_MS).toISOString();
     };
     return stops.map(stop => {
          const arrivalAt = instant(stop.arrival);
          const arrivalDay = day;
          const boardingAt = instant(stop.departure);
          return { ...stop, arrivalAt, arrivalDay, boardingAt, departureDay: day };
     });
};

module.exports = { timetable, railwayDate, shiftDate };
