// Validate the rendered Compose model without logging its credentials.
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { X509Certificate, createPrivateKey } = require('node:crypto');
const { parseEnv } = require('node:util');
const root = resolve(__dirname, '..');

function validate(services, demo) {
     const web = services.web;
     const origin = services['api-gateway'].environment.ALLOWED_ORIGINS;
     const parsed = new URL(origin);
     if (parsed.protocol !== 'https:' || parsed.origin !== origin) throw Error('Set PUBLIC_ORIGIN to a single HTTPS origin');
     const ids = ['user', 'admin', 'booking', 'inventory', 'payment'];
     const stores = ids.map(name => {
          const url = new URL(services[name + '-service'].environment.DATABASE_URL);
          if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.pathname.length < 2) throw Error('Check database for ' + name);
          return url.host + url.pathname;
     });
     if (new Set(stores).size !== stores.length) throw Error('Use five separate databases');
     const user = services['user-service'].environment;
     const secrets = [user.JWT_ACCESS_SECRET, user.JWT_REFRESH_SECRET, user.INTERNAL_SERVICE_KEY, user.OTP_HMAC_SECRET];
     if (secrets.some(key => !key || key.trim().length < 32) || new Set(secrets).size !== secrets.length) {
          throw Error('Use four distinct secrets of at least 32 characters');
     }
     const payment = services['payment-service'].environment;
     if (!payment.RAZORPAY_KEY_ID.startsWith('rzp_test_') ||
          payment.RAZORPAY_KEY_SECRET === payment.RAZORPAY_WEBHOOK_SECRET) {
          throw Error('Staging requires Test Mode and a separate webhook secret');
     }
     if (!demo && (!services.web.image || services.web.image.endsWith(':local') ||
          payment.RAZORPAY_KEY_ID === 'rzp_test_local' || services['notification-service'].environment.MAIL_SEND.endsWith('.invalid'))) {
          throw Error('Provide a staging image tag, provider test key and verified sender');
     }
     if (!demo && (user.GOOGLE_CLIENT_ID === 'local.invalid' || payment.PAYMENT_RECONCILIATION !== 'true')) {
          throw Error('Configure Google login and payment reconciliation for staging');
     }
     if (demo && (origin !== 'https://localhost:8443' || web.ports[0].host_ip !== '127.0.0.1' ||
          payment.PAYMENT_RECONCILIATION !== 'false' || user.GOOGLE_CLIENT_ID !== 'local.invalid')) {
          throw Error('Demo must remain local with sandbox credentials');
     }
     for (const [name, service] of Object.entries(services)) {
          if (name !== 'web' && service.ports?.length) throw Error('Unexpected published port on ' + name);
     }
}

function compose(mode) {
     if (!['demo', 'staging'].includes(mode)) throw Error('Expected demo or staging');
     const demo = mode === 'demo';
     const file = demo ? 'tmp/deploy-demo/.env' : 'tmp/staging/.env';
     const args = ['compose', '--env-file', file, '-f', 'compose.deploy.yml'];
     if (demo) args.push('-f', 'compose.demo.yml');
     const config = parseEnv(readFileSync(resolve(root, file), 'utf8'));
     const env = { ...process.env, ...config };
     // Do not let a caller's project name reuse another stack or its volumes.
     delete env.COMPOSE_PROJECT_NAME;
     const run = (params, output = false) => execFileSync('docker', [...args, ...params], {
          cwd: root, env, encoding: 'utf8', timeout: output ? 30000 : undefined,
          stdio: output ? ['ignore', 'pipe', 'inherit'] : 'inherit',
     });
     return { config, demo, run };
}

function launch(mode, action) {
     if (!['check', 'build', 'up', 'stop', 'seed'].includes(action)) {
          throw Error('Usage: node deploy/launch.js demo|staging check|build|up|stop|seed');
     }
     const { config, demo, run } = compose(mode);
     if (action === 'stop') return run(['stop']);
     const { services } = JSON.parse(run(['config', '--format', 'json'], true));
     validate(services, demo);
     const tls = resolve(root, config.TLS_DIRECTORY);
     const cert = new X509Certificate(readFileSync(resolve(tls, 'fullchain.pem')));
     const key = createPrivateKey(readFileSync(resolve(tls, 'privkey.pem')));
     const host = new URL(config.PUBLIC_ORIGIN).hostname;
     if (!cert.checkPrivateKey(key) || !cert.checkHost(host) ||
          Date.parse(cert.validTo) <= Date.now() || Date.parse(cert.validFrom) > Date.now()) {
          throw Error('Check TLS dates, hostname and private key');
     }
     if (action === 'check') return console.log('Compose configuration, certificate and key checks passed.');
     if (action === 'build') return run(['--parallel', '1', 'build']);
     if (action === 'seed') {
          if (!demo) throw Error('Seeding is only supported in the local demo');
          return run(['exec', '-T', '-e', 'NODE_ENV=development', '-e', 'TRIVIO_DEMO_SEED=true',
               'admin-service', 'node', 'prisma/seed.js']);
     }
     run(['up', '-d', '--no-build', '--wait', '--wait-timeout', '600']);
}
if (require.main === module) {
     try { launch(process.argv[2], process.argv[3]); }
     catch (error) {
          console.error(error.code === 'ERR_INVALID_URL' ? 'Invalid URL in deployment environment' : error.message);
          process.exitCode = 1;
     }
}
module.exports = { validate, compose };
