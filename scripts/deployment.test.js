const test = require('node:test');
const assert = require('node:assert/strict');
const { validate } = require('../deploy/launch');

function model() {
     const services = {
          web: { image: 'trivio/web:release', ports: [{ host_ip: '127.0.0.1' }] },
          'api-gateway': { environment: { ALLOWED_ORIGINS: 'https://localhost:8443' } },
          'notification-service': { environment: { MAIL_SEND: 'test@example.invalid' } },
     };
     for (const name of ['booking', 'admin', 'inventory', 'payment', 'user']) {
          services[name + '-service'] = { environment: { DATABASE_URL: 'postgresql://db/' + name } };
     }
     Object.assign(services['user-service'].environment, {
          JWT_ACCESS_SECRET: 'a'.repeat(32), JWT_REFRESH_SECRET: 'b'.repeat(32),
          OTP_HMAC_SECRET: 'c'.repeat(32), INTERNAL_SERVICE_KEY: 'd'.repeat(32),
          GOOGLE_CLIENT_ID: 'local.invalid',
     });
     Object.assign(services['payment-service'].environment, {
          RAZORPAY_KEY_ID: 'rzp_test_local', RAZORPAY_KEY_SECRET: 'api', RAZORPAY_WEBHOOK_SECRET: 'hook',
          PAYMENT_RECONCILIATION: 'false',
     });
     return services;
}

test('demo preflight rejects shared stores, port exposure, reused credentials and live billing', () => {
     validate(model(), true);
     for (const change of [
          s => { s['admin-service'].environment.DATABASE_URL = 'postgresql://db/user'; },
          s => { s.web.ports[0].host_ip = '0.0.0.0'; },
          s => { s['api-gateway'].ports = [{ target: 4000 }]; },
          s => { s['user-service'].environment.JWT_ACCESS_SECRET = 'b'.repeat(32); },
          s => { s['payment-service'].environment.RAZORPAY_KEY_ID = 'rzp_live_fixture'; },
          s => { s['payment-service'].environment.RAZORPAY_WEBHOOK_SECRET = 'api'; },
          s => { s['api-gateway'].environment.ALLOWED_ORIGINS = 'http://localhost:8443'; },
     ]) {
          const config = model();
          change(config);
          assert.throws(() => validate(config, true));
     }
});

test('staging rejects the demo defaults and requires an HTTPS origin and reconciliation', () => {
     const config = model();
     assert.throws(() => validate(config, false));
     config['api-gateway'].environment.ALLOWED_ORIGINS = 'https://trivio.example';
     config['user-service'].environment.GOOGLE_CLIENT_ID = 'example';
     config['notification-service'].environment.MAIL_SEND = 'sender@trivio.example';
     config['payment-service'].environment.RAZORPAY_KEY_ID = 'rzp_test_fixture';
     assert.throws(() => validate(config, false), /reconciliation/);
     config['payment-service'].environment.PAYMENT_RECONCILIATION = 'true';
     validate(config, false);
});
