const { BadRequestError } = require('../utils/error');

const triple = ['LOWER', 'MIDDLE', 'UPPER', 'LOWER', 'MIDDLE', 'UPPER', 'SIDE_LOWER', 'SIDE_UPPER'];
const layouts = {
     SL: triple,
     '3A': triple,
     '2A': ['LOWER', 'UPPER', 'LOWER', 'UPPER', 'SIDE_LOWER', 'SIDE_UPPER'],
};

// Keep seatNumber unique across the train for legacy clients and seat locks.
// Printed berth numbers restart at one in each coach.
function buildSeats(coaches) {
     if (!Array.isArray(coaches) || !coaches.length || coaches.length > 24) {
          throw new BadRequestError('Provide between 1 and 24 coaches');
     }
     const codes = new Set();
     const fares = new Map();
     const seats = [];
     for (const coach of coaches) {
          const { travelClass, price, bays } = coach || {};
          const coachCode = typeof coach?.coachCode === 'string' ? coach.coachCode.trim().toUpperCase() : '';
          if (!/^[A-Z][A-Z0-9]{0,5}$/.test(coachCode) || codes.has(coachCode)) {
               throw new BadRequestError('Use unique coach codes of up to six letters or digits starting with a letter');
          }
          if (typeof travelClass !== 'string' || !Object.hasOwn(layouts, travelClass) ||
               !Number.isInteger(bays) || bays < 1 || bays > 10) {
               throw new BadRequestError('Select SL, 3A or 2A and between 1 and 10 bays');
          }
          if (!Number.isInteger(price) || price < 1 || price > 100000 ||
               (fares.has(travelClass) && fares.get(travelClass) !== price)) {
               throw new BadRequestError('Set one whole-rupee fare per class between 1 and 100000');
          }
          codes.add(coachCode);
          fares.set(travelClass, price);
          const pattern = layouts[travelClass];
          for (let i = 0; i < bays * pattern.length; i++) {
               seats.push({ seatNumber: seats.length + 1, coachCode, travelClass,
                    berthNumber: i + 1, seatType: pattern[i % pattern.length], price });
          }
     }
     return seats;
}

module.exports = { buildSeats };
