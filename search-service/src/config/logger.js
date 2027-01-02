const { rollingStream } = require('../../../shared/utils/rollingLog');
const winston = require('winston');
const { config } = require('./index');

const logFormat = winston.format.combine(
     winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
     winston.format.errors({ stack: true }),
     winston.format.splat(),
     winston.format.json()
);

const logger = winston.createLogger({
     level: config.NODE_ENV === 'production' ? 'info' : 'debug',
     format: logFormat,
     defaultMeta: { service: config.SERVICE_NAME },
     transports: [
          new winston.transports.Console({
               format: winston.format.combine(
                    winston.format.colorize(),
                    winston.format.printf(({ timestamp, level, message, service, ...meta }) => {
                         let msg = `${timestamp} [${service}] ${level}: ${message}`;
                         if (Object.keys(meta).length > 0) {
                              msg += ` ${JSON.stringify(meta)}`;
                         }
                         return msg;
                    })
               )
          }),
          // Managed local sessions and containers already capture console output.
          ...(!process.env.TRIVIO_LOCAL_SERVICE && config.NODE_ENV !== 'production' ? [
               new winston.transports.Stream({ stream: rollingStream('logs/error.log'), level: 'error' }),
               new winston.transports.Stream({ stream: rollingStream('logs/combined.log') }),
          ] : []),
     ]
});

module.exports = logger;