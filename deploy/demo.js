// Local-only credentials. Never write to service .env files or install a trust root.
const fs = require('node:fs');
const { randomBytes } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { resolve } = require('node:path');

const root = resolve(__dirname, '../tmp/deploy-demo');
const tls = resolve(root, 'tls');
if (fs.existsSync(root)) throw new Error('Demo directory exists. Reuse its configuration to preserve volume credentials.');
const windowsOpenSSL = 'C:/Program Files/Git/usr/bin/openssl.exe';
const command = fs.existsSync(windowsOpenSSL) ? windowsOpenSSL : 'openssl';
execFileSync(command, ['version']);
fs.mkdirSync(tls, { recursive: true, mode: 0o700 });
execFileSync(command, [
     'req', '-x509', '-nodes', '-newkey', 'rsa:2048', '-days', '14', '-subj', '/CN=localhost',
     '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1', '-keyout', 'privkey.pem', '-out', 'fullchain.pem',
], { cwd: tls, stdio: 'pipe' });
// Restrict access on the host via the parent. Nginx runs as UID 101 inside its mount.
if (process.platform !== 'win32') {
     fs.chmodSync(root, 0o700);
     fs.chmodSync(tls, 0o755);
     fs.chmodSync(resolve(tls, 'privkey.pem'), 0o644);
}
const secret = () => randomBytes(32).toString('hex');
const settings = {
     IMAGE_TAG: 'phase15', PUBLIC_ORIGIN: 'https://localhost:8443', WEB_BIND: '127.0.0.1', HTTPS_PORT: '8443',
     TLS_DIRECTORY: './tmp/deploy-demo/tls',
     JWT_ACCESS_SECRET: secret(), JWT_REFRESH_SECRET: secret(), INTERNAL_SERVICE_KEY: secret(), OTP_HMAC_SECRET: secret(),
     DB_ADMIN_PASSWORD: secret(), REDIS_PASSWORD: secret(), CLUSTER_ID: randomBytes(16).toString('base64url'),
     KAFKA_BROKER: 'demo-kafka:9092', ELASTICSEARCH_URL: 'http://demo-search:9200',
     GOOGLE_CLIENT_ID: 'local.invalid', RAZORPAY_KEY_ID: 'rzp_test_local',
     RAZORPAY_KEY_SECRET: secret(), RAZORPAY_WEBHOOK_SECRET: secret(), PAYMENT_RECONCILIATION: 'false',
     SENDGRID_API_KEY: 'SG.' + 'x'.repeat(22) + '.' + 'x'.repeat(43), MAIL_SEND: 'demo@example.invalid',
};
settings.REDIS_URL = 'redis://:' + settings.REDIS_PASSWORD + '@demo-redis:6379';
for (const service of ['admin', 'inventory', 'user', 'booking', 'payment']) {
     const password = secret();
     settings[service.toUpperCase() + '_PASSWORD'] = password;
     settings[service.toUpperCase() + '_DATABASE_URL'] = 'postgresql://demo_' + service + ':' + password +
          '@demo-postgres:5432/' + service + '_service_database';
}
fs.writeFileSync(resolve(root, '.env'), Object.entries(settings).map(([k, v]) => k + '=' + v).join('\n') + '\n',
     { mode: 0o600, flag: 'wx' });
console.log('Local demo configuration created in tmp/deploy-demo');
