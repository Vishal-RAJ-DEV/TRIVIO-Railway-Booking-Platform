const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { parse } = require('../user-service/node_modules/dotenv');

const ports = {
     'api-gateway': 4000, 'user-service': 4001, 'search-service': 4002,
     'admin-service': 4003, 'notification-service': 4004, 'booking-service': 4005,
     'payment-service': 4006, 'inventory-service': 4007,
};

function check(read, integrations) {
     const errors = [];
     const env = Object.fromEntries(Object.keys(ports).map(name => [name, read(name)]));
     const requireValue = (service, key, expected) => {
          const value = env[service][key];
          if (!value || (expected !== undefined && value !== expected)) errors.push(service + '/' + key);
     };
     requireValue('api-gateway', 'INTERNAL_SERVICE_KEY', env['user-service'].INTERNAL_SERVICE_KEY);
     for (const [service, port] of Object.entries(ports)) {
          requireValue(service, 'PORT', String(port));
          if (service === 'api-gateway') continue;
          requireValue(service, 'KAFKA_BROKER', 'localhost:9093');
          if (service !== 'search-service') {
               requireValue(service, 'INTERNAL_SERVICE_KEY', env['user-service'].INTERNAL_SERVICE_KEY);
               if (service !== 'notification-service') requireValue(service, 'DATABASE_URL');
          }
          const key = service.split('-')[0].toUpperCase() + '_SERVICE_URL';
          for (const caller of ['api-gateway', 'booking-service', 'search-service']) {
               if (key in env[caller]) requireValue(caller, key, 'http://localhost:' + port);
          }
     }
     for (const service of ['api-gateway', 'user-service']) {
          for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'REDIS_URL']) {
               requireValue(service, key, env['api-gateway'][key]);
          }
          if (!env[service].ALLOWED_ORIGINS?.split(',').map(x => x.trim()).includes('http://localhost:3000')) {
               errors.push(service + '/ALLOWED_ORIGINS');
          }
     }
     requireValue('user-service', 'OTP_HMAC_SECRET');
     requireValue('search-service', 'ELASTICSEARCH_URL');
     if (env['search-service'].ES_RECREATE_INDICES === 'true') errors.push('search-service/ES_RECREATE_INDICES');
     if (integrations) {
          env.frontend = read('frontend');
          requireValue('frontend', 'VITE_GOOGLE_CLIENT_ID', env['user-service'].GOOGLE_CLIENT_ID);
          requireValue('user-service', 'GOOGLE_CLIENT_ID');
          requireValue('notification-service', 'SENDGRID_API_KEY');
          requireValue('notification-service', 'MAIL_SEND');
          requireValue('notification-service', 'FRONTEND_URL', 'http://localhost:3000');
          if (!env['payment-service'].RAZORPAY_KEY_ID?.startsWith('rzp_test_')) errors.push('payment-service/RAZORPAY_KEY_ID');
          requireValue('payment-service', 'RAZORPAY_KEY_SECRET');
          requireValue('payment-service', 'RAZORPAY_WEBHOOK_SECRET');
          requireValue('payment-service', 'PAYMENT_RECONCILIATION', 'true');
     }
     return errors;
}

if (require.main === module) {
     const frontend = process.argv.slice(2).find(arg => !arg.startsWith('--')) || 'frontend';
     const errors = check(service => {
          const folder = service === 'frontend' ? frontend : service;
          try {
               return parse(readFileSync(join(__dirname, '..', folder, '.env')));
          } catch {
               return {};
          }
     }, process.argv.includes('--integrations'));
     if (errors.length) {
          console.error('Check local configuration for ' + errors.join(', '));
          process.exitCode = 1;
     } else console.log('Local configuration checks passed.');
}

module.exports = { check };
