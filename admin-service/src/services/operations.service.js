const prisma = require('../config/prisma');
const { railwayDate, shiftDate } = require('../../../shared/utils/timetable');
const { BadRequestError, ConflictError, NotFoundError } = require('../utils/error');

const publicFields = { id: true, status: true, runningState: true, delayMinutes: true, publicNote: true, reportedAt: true };

function datesFor({ start, end, weekdays }, today = railwayDate()) {
     const valid = day => typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day) &&
          Number.isFinite(Date.parse(day)) && shiftDate(day, 0) === day;
     if (!valid(start) || !valid(end) || start < today || end < start || end > shiftDate(start, 89) ||
          !Array.isArray(weekdays) || !weekdays.length || !weekdays.every(d => Number.isInteger(d) && d >= 0 && d <= 6)) {
          throw new BadRequestError('Choose weekdays and a valid range of up to 90 days starting today or later');
     }
     const dates = [];
     for (let date = start; date <= end; date = shiftDate(date, 1)) {
          if (weekdays.includes(new Date(date).getUTCDay())) dates.push(date);
     }
     if (!dates.length || dates.length > 31) throw new BadRequestError('Choose between 1 and 31 departures per batch');
     return dates;
}

async function preview(trainId, params) {
     const dates = datesFor(params);
     const train = await prisma.train.findUnique({ where: { id: trainId }, select: { route: { select: { id: true } }, totalSeats: true } });
     if (!train?.route || !train.totalSeats) throw new BadRequestError('Choose a train with a route and seats');
     const existing = await prisma.schedule.findMany({
          where: { trainId, departureDate: { in: dates.map(d => new Date(d)) } },
          select: { departureDate: true, status: true },
     });
     const byDate = new Map(existing.map(row => [row.departureDate.toISOString().slice(0, 10), row.status]));
     return dates.map(date => ({ date, status: byDate.get(date) || 'NEW' }));
}

function reportData({ runningState, delayMinutes, publicNote }) {
     const note = typeof publicNote === 'string' ? publicNote.trim() : '';
     if (!['ON_TIME', 'DELAYED', 'DISRUPTED', 'ARRIVED'].includes(runningState) || note.length > 240 ||
          (runningState === 'DISRUPTED' && !note)) throw new BadRequestError('Check status and public message');
     if (runningState === 'DELAYED' && (!Number.isInteger(delayMinutes) || delayMinutes < 1 || delayMinutes > 1440)) {
          throw new BadRequestError('Enter a delay of 1 to 1440 minutes');
     }
     return { runningState, delayMinutes: runningState === 'DELAYED' ? delayMinutes : null,
          publicNote: note || null, reportedAt: new Date() };
}

async function read(id) {
     const schedule = await prisma.schedule.findUnique({ where: { id }, select: publicFields });
     if (!schedule) throw new NotFoundError('Schedule not found');
     return schedule;
}

async function publish(id, input) {
     const result = await prisma.schedule.updateMany({
          where: { id, status: 'ACTIVE' }, data: reportData(input),
     });
     if (!result.count) throw new ConflictError('Only active schedules can be updated');
     return read(id);
}

module.exports = { datesFor, preview, read, reportData, publish };
