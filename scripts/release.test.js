const test = require('node:test');
const assert = require('node:assert/strict');
const { verifyFiles } = require('./release');

const files = ['frontend/test/checkout-browser.mjs', 'scripts/test-local-journey.js',
     'frontend/package-lock.json', 'api-gateway/package-lock.json', 'frontend/.env.example'];
for (const service of ['admin', 'booking', 'inventory', 'payment', 'user']) {
     const folder = service + '-service/prisma/migrations/';
     files.push(folder + 'migration_lock.toml', folder + 'initial/migration.sql');
}

test('release requires a paired browser suite and migrations for all five stores', () => {
     verifyFiles(files);
     for (const missing of files.filter(path => !path.endsWith('.example'))) {
          assert.throws(() => verifyFiles(files.filter(path => path !== missing)), /Missing/);
     }
});

test('release blocks local configuration, key files, logs and generated directories', () => {
     for (const path of ['.env', 'user-service/.env.local', 'keys.env', 'local.pem',
          'frontend/dist/index.html', 'tmp/data', 'logs/run.log', 'api-gateway/node_modules/module.js']) {
          assert.throws(() => verifyFiles([...files, path]), /Unexpected local file/);
     }
});
