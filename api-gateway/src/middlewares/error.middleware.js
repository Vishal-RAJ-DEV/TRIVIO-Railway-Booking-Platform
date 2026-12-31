const { AppError } = require('../utils/error');
const logger = require('../config/logger');

module.exports = (err, req, res, next) => {
     if (res.headersSent) return next(err);
     if (err instanceof AppError) {
          return res.status(err.statusCode).json({ success: false, error: err.code, message: err.message });
     }
     if (err.type === 'entity.too.large') {
          return res.status(413).json({ success: false, error: 'BODY_TOO_LARGE', message: 'Request body too large' });
     }
     if (err.type === 'entity.parse.failed' || err instanceof URIError) {
          return res.status(400).json({ success: false, error: 'INVALID_REQUEST', message: 'Invalid request format' });
     }
     logger.error('Unexpected gateway error for request ' + req.headers['x-request-id']);
     return res.status(500).json({ success: false, error: 'SERVER_ERROR', message: 'Internal Server Error' });
};
