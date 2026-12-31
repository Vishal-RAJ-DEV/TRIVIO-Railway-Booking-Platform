const logger = require('../config/logger');
const { requestLog } = require('../../../shared/utils/requestLog');

module.exports = { reqLogger: requestLog(logger, true) };
