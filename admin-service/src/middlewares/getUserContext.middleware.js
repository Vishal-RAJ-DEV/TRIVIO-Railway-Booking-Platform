const { config } = require('../config');
const { UnauthorizedError } = require('../utils/error');

/**
 * Extract user context from gateway headers
 * Gateway sets x-user-id after JWT verification
 */
function getUserContext(req, res, next) {
     const userId = req.headers['x-user-id'];

     if (!userId || !config.INTERNAL_SERVICE_KEY || req.get('x-internal-service-key') !== config.INTERNAL_SERVICE_KEY) {
          return next(
               new UnauthorizedError('User context missing - must come through gateway')
          );
     }

     req.user = { id: userId };
     next();
}

module.exports = { getUserContext };
