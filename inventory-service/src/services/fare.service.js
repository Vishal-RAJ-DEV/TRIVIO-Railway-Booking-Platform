const { BadRequestError } = require('../utils/error');

// The demo tariff is proportional to kilometres rounded to the nearest rupee.
function legFare(trainNumber, price, from, to, total) {
     if (trainNumber !== '99007' || price == null) return price;
     if (![from, to, total].every(Number.isFinite) || from < 0 || to <= from || to > total) {
          throw new BadRequestError('No verified distance for this journey');
     }
     return Math.max(1, Math.round(price * (to - from) / total));
}

module.exports = { legFare };
