const { config } = require('../config');

function requireAdmin(req, res, next) {
     const userId = String(req.user?.id || '');
     if (!userId || !config.ADMIN_USER_IDS.includes(userId)) {
          return res.status(403).json({
               success: false,
               code: 'ADMIN_FORBIDDEN',
               message: 'Admin access is required for this operation.',
          });
     }
     return next();
}

module.exports = { requireAdmin };
