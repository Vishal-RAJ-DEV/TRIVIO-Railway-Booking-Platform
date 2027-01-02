require('dotenv').config();
const emailConsumer = require('./kafka/consumer/email.consumer');
const logger = require('./config/logger');
async function startNotificationService() {
     try {
          logger.info('Starting Notification Service...');

          const requiredEnvVars = ['SENDGRID_API_KEY', 'MAIL_SEND', 'KAFKA_BROKER'];
          const missing = requiredEnvVars.filter(varName => !process.env[varName]);

          if (missing.length > 0) {
               throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
          }

          await emailConsumer.start();

          // Container liveness only. Start after the Kafka subscription succeeds.
          if (process.env.WORKER_HEALTH_PORT) {
               require('node:http').createServer((req, res) => {
                    res.writeHead(req.url === '/health' && req.method === 'GET' ? 200 : 404).end();
               }).listen(Number(process.env.WORKER_HEALTH_PORT), '127.0.0.1');
          }

          logger.info('✅ Notification Service started successfully');
          logger.info('Service is ready to process notifications');

     } catch (error) {
          logger.error('Failed to start Notification Service', {
               error: error.message,
               stack: error.stack
          });
          process.exit(1);
     }
}

process.on('unhandledRejection', (reason, promise) => {
     logger.error('Unhandled Rejection', { reason, promise });
});

process.on('uncaughtException', (error) => {
     logger.error('Uncaught Exception', { error: error.message, stack: error.stack });
     process.exit(1);
});

startNotificationService();