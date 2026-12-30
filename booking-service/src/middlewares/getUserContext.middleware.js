const { config } = require('../config');
const { UnauthorizedError } = require('../utils/error');

function getUserContext(req, res, next) {
     const userId = req.headers['x-user-id'];

     if (!userId || !config.INTERNAL_SERVICE_KEY || req.get('x-gateway-key') !== config.INTERNAL_SERVICE_KEY) {
          return next(
               new UnauthorizedError('User context missing - must come through gateway')
          );
     }

     req.user = { id: userId };
     next();
}

module.exports = { getUserContext };
