require('dotenv').config();
const { setTimeout: delay } = require('node:timers/promises');
const prisma = require('../src/config/prisma');
const logger = require('../src/config/logger');
const { connectProducer, disconnectProducer } = require('../src/config/kafka');
const stationService = require('../src/services/station.service');
const trainService = require('../src/services/train.service');
const scheduleService = require('../src/services/schedule.service');
const { stations, trains, coachTrain, departureDates } = require('./railway.data');

// Route and schedule events have different topics. Wait for the route projection
// before publishing a schedule, or search may consume the schedule first.
const demo = process.env.TRIVIO_DEMO_SEED === 'true';
const searchHost = demo ? 'search-service' : 'localhost';
const waitForRoute = async (trainId, stops) => {
     const query = new URLSearchParams({ from: stops[0].code, to: stops.at(-1).code });
     for (let attempt = 0; attempt < 60; attempt++) {
          const response = await fetch('http://' + searchHost + ':4002/trains?' + query, {
               signal: AbortSignal.timeout(10000),
          });
          if (!response.ok) throw new Error('Route search failed with HTTP ' + response.status);
          const { data } = await response.json();
          if (data.trains.some(train => train.trainId === trainId)) return;
          await delay(1000);
     }
     throw new Error('Route was not indexed for train ' + trainId);
};

const seed = async () => {
     const database = new URL(process.env.DATABASE_URL);
     const localTarget = ['localhost', '127.0.0.1'].includes(database.hostname) &&
          ['localhost:9093', '127.0.0.1:9093'].includes(process.env.KAFKA_BROKER);
     const demoTarget = database.hostname === 'demo-postgres' && database.username === 'demo_admin' &&
          process.env.KAFKA_BROKER === 'demo-kafka:9092';
     if (process.env.NODE_ENV !== 'development' || database.pathname !== '/admin_service_database' ||
          !(demo ? demoTarget : localTarget)) {
          throw new Error('Seeding requires the local development admin database and Kafka broker');
     }

     for (const port of [4002, 4007]) {
          const host = port === 4002 ? searchHost : (demo ? 'inventory-service' : 'localhost');
          const response = await fetch('http://' + host + ':' + port + '/health', { signal: AbortSignal.timeout(5000) });
          if (!response.ok) throw new Error('Service unavailable on port ' + port);
     }
     await connectProducer();
     const dates = departureDates();
     const stationIds = new Map();
     for (const station of stations) {
          const existing = await prisma.station.findUnique({ where: { code: station.code } });
          const saved = existing || await stationService.createStation(station);
          stationIds.set(saved.code, saved.id);
     }

     let created = 0;
     for (const { stops, ...data } of [...trains, coachTrain]) {
          const existing = await prisma.train.findUnique({ where: { trainNumber: data.trainNumber } });
          if (existing && (existing.trainName !== data.trainName || existing.coachName !== data.coachName)) {
               throw new Error('Conflicting train ' + data.trainNumber + '. Existing data was preserved.');
          }
          const train = existing || await trainService.createTrain(data);
          const trainId = train.id;
          const route = await prisma.route.findUnique({
               where: { trainId },
               include: { routeStations: { orderBy: { sequenceNumber: 'asc' } } },
          });
          const routeStops = stops.map(({ code, ...stop }) => ({ ...stop, stationId: stationIds.get(code) }));
          if (!route) {
               await trainService.createRoute({ trainId, stations: routeStops });
          } else if (route.routeStations.length !== stops.length ||
               routeStops.some((stop, index) => stop.stationId !== route.routeStations[index].stationId)) {
               throw new Error('Conflicting route for ' + data.trainNumber);
          }
          await waitForRoute(trainId, stops);
          const schedules = await prisma.schedule.findMany({
               where: { trainId, departureDate: { in: dates.map(date => new Date(date)) } },
               select: { departureDate: true },
          });
          const existingDates = new Set(schedules.map(row => row.departureDate.toISOString().slice(0, 10)));
          for (const departureDate of dates) {
               // Preserve cancelled schedules and any existing seat assignments.
               if (existingDates.has(departureDate)) continue;
               await scheduleService.createSchedule({ trainId, departureDate });
               created++;
          }
     }
     logger.info('Created ' + created + ' schedules for ' + dates[0] + ' through ' + dates.at(-1));
};

seed().catch(error => {
     logger.error('Seed failed: ' + error.message);
     process.exitCode = 1;
}).finally(async () => {
     await Promise.allSettled([disconnectProducer(), prisma.$disconnect()]);
});
