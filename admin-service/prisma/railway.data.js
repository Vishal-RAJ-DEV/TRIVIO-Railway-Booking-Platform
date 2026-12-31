// Selected stops from public timetables. Prices and the single coach are local test fixtures.
const stations = [
     ['NDLS', 'New Delhi', 'Delhi', 'Delhi'],
     ['KOTA', 'Kota Junction', 'Kota', 'Rajasthan'],
     ['NAD', 'Nagda Junction', 'Nagda', 'Madhya Pradesh'],
     ['RTM', 'Ratlam Junction', 'Ratlam', 'Madhya Pradesh'],
     ['BRC', 'Vadodara Junction', 'Vadodara', 'Gujarat'],
     ['ST', 'Surat', 'Surat', 'Gujarat'],
     ['BVI', 'Borivali', 'Mumbai', 'Maharashtra'],
     ['MMCT', 'Mumbai Central', 'Mumbai', 'Maharashtra'],
     ['MAS', 'MGR Chennai Central', 'Chennai', 'Tamil Nadu'],
     ['AJJ', 'Arakkonam Junction', 'Arakkonam', 'Tamil Nadu'],
     ['KPD', 'Katpadi Junction', 'Vellore', 'Tamil Nadu'],
     ['JTJ', 'Jolarpettai Junction', 'Jolarpettai', 'Tamil Nadu'],
     ['BWT', 'Bangarapet Junction', 'Bangarapet', 'Karnataka'],
     ['SBC', 'KSR Bengaluru', 'Bengaluru', 'Karnataka'],
     ['AII', 'Ajmer Junction', 'Ajmer', 'Rajasthan'],
     ['JP', 'Jaipur Junction', 'Jaipur', 'Rajasthan'],
     ['DO', 'Dausa', 'Dausa', 'Rajasthan'],
     ['BKI', 'Bandikui Junction', 'Bandikui', 'Rajasthan'],
     ['BTE', 'Bharatpur Junction', 'Bharatpur', 'Rajasthan'],
     ['AF', 'Agra Fort', 'Agra', 'Uttar Pradesh'],
].map(([code, name, city, state]) => ({ code, name, city, state }));

const berthPattern = ['LOWER', 'MIDDLE', 'UPPER', 'LOWER', 'MIDDLE', 'UPPER', 'SIDE_LOWER', 'SIDE_UPPER'];

const train = (trainNumber, trainName, price, stops) => ({
     trainNumber, trainName, coachName: 'Demo B1',
     seats: Array.from({ length: 72 }, (_, index) => ({
          seatNumber: index + 1, seatType: berthPattern[index % berthPattern.length], price,
     })),
     stops: stops.map(([code, distanceFromOrigin, arrivalTime, departureTime], index) => ({
          code, sequenceNumber: index + 1, distanceFromOrigin, arrivalTime, departureTime,
     })),
});

const trains = [
     train('12952', 'Mumbai Tejas Rajdhani Express', 2450, [
          ['NDLS', 0, null, '16:55'], ['KOTA', 465, '21:30', '21:40'],
          ['NAD', 690, '23:57', '23:59'], ['RTM', 731, '00:30', '00:33'],
          ['BRC', 993, '03:40', '03:50'], ['ST', 1122, '05:13', '05:18'],
          ['BVI', 1355, '07:38', '07:40'], ['MMCT', 1384, '08:35', null],
     ]),
     train('12951', 'New Delhi Tejas Rajdhani Express', 2450, [
          ['MMCT', 0, null, '17:00'], ['BVI', 30, '17:20', '17:22'],
          ['ST', 263, '19:43', '19:48'], ['BRC', 392, '21:06', '21:16'],
          ['RTM', 653, '00:25', '00:28'], ['NAD', 695, '01:08', '01:10'],
          ['KOTA', 920, '03:15', '03:20'], ['NDLS', 1384, '08:32', null],
     ]),
     train('12607', 'Lalbagh Superfast Express', 420, [
          ['MAS', 0, null, '15:30'], ['AJJ', 69, '16:28', '16:30'],
          ['KPD', 130, '17:28', '17:30'], ['JTJ', 214, '18:53', '18:55'],
          ['BWT', 292, '19:58', '19:59'], ['SBC', 362, '21:55', null],
     ]),
     train('12608', 'Lalbagh Superfast Express', 420, [
          ['SBC', 0, null, '06:25'], ['BWT', 71, '07:29', '07:30'],
          ['JTJ', 149, '08:38', '08:40'], ['KPD', 232, '09:48', '09:50'],
          ['AJJ', 293, '10:43', '10:45'], ['MAS', 362, '12:20', null],
     ]),
     train('12195', 'Agra Fort Ajmer Intercity Express', 385, [
          ['AF', 0, null, '06:00'], ['BTE', 54, '06:55', '07:00'],
          ['BKI', 151, '08:38', '08:40'], ['DO', 180, '09:03', '09:05'],
          ['JP', 241, '10:15', '10:25'], ['AII', 376, '12:45', null],
     ]),
     train('12196', 'Ajmer Agra Fort Intercity Express', 385, [
          ['AII', 0, null, '14:55'], ['JP', 135, '16:45', '16:50'],
          ['DO', 196, '17:47', '17:49'], ['BKI', 225, '18:28', '18:30'],
          ['BTE', 322, '19:50', '19:55'], ['AF', 376, '21:40', null],
     ]),
];

// Fictional service and fixed class fares for local checkout tests only.
const coachTrain = {
     trainNumber: '99007', trainName: 'Trivio Demo Express', coachName: 'S1 / B1 / B2 / A1',
     stops: trains[0].stops,
     coaches: [
          { coachCode: 'S1', travelClass: 'SL', bays: 9, price: 550 },
          { coachCode: 'B1', travelClass: '3A', bays: 9, price: 1250 },
          { coachCode: 'B2', travelClass: '3A', bays: 9, price: 1250 },
          { coachCode: 'A1', travelClass: '2A', bays: 9, price: 1850 },
     ],
};

const departureDates = (now = new Date()) => {
     const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
     const date = new Date(today + 'T00:00:00Z');
     return Array.from({ length: 14 }, () => {
          date.setUTCDate(date.getUTCDate() + 1);
          return date.toISOString().slice(0, 10);
     });
};

module.exports = { stations, trains, coachTrain, departureDates };
