// Verify the same migration command used at release without touching an application database.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { readdirSync } = require('node:fs');
const { resolve } = require('node:path');
const { Client } = require('../user-service/node_modules/pg');

async function verify(service, url) {
     const cwd = resolve(__dirname, '..', service + '-service');
     const migrations = readdirSync(resolve(cwd, 'prisma/migrations'), { withFileTypes: true })
          .filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
     assert.ok(migrations.length, 'Missing migrations in ' + service);
     const name = 'trivio_verify_' + randomBytes(12).toString('hex');
     const admin = new Client({ connectionString: url.href });
     await admin.connect();
     try {
          await admin.query('CREATE DATABASE "' + name + '"');
          try {
               const database = new URL(url);
               database.pathname = '/' + name;
               const env = { ...process.env, DATABASE_URL: database.href };
               const cli = resolve(cwd, 'node_modules/prisma/build/index.js');
               execFileSync(process.execPath, [cli, 'migrate', 'deploy'], { cwd, env, stdio: 'inherit', timeout: 120000 });
               const client = new Client({ connectionString: database.href });
               await client.connect();
               try {
                    const { rows } = await client.query('SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL');
                    assert.deepEqual(rows.map(row => row.migration_name).sort(), migrations);
                    console.log(service + ' verified ' + migrations.length + ' migrations');
               } finally {
                    await client.end();
               }
               if (service === 'payment' && process.argv.includes('--payment-tests')) {
                    execFileSync(process.execPath, ['--test', 'test/local-partial.js', 'test/local-retry.js'], {
                         cwd, env: { ...env, NODE_ENV: 'development' }, stdio: 'inherit', timeout: 120000,
                    });
               }
          } finally {
               await admin.query('DROP DATABASE "' + name + '" WITH (FORCE)');
          }
     } finally {
          await admin.end();
     }
}

async function main() {
     assert.ok(process.env.TEST_POSTGRES_URL, 'Provide TEST_POSTGRES_URL for a local PostgreSQL maintenance database');
     const url = new URL(process.env.TEST_POSTGRES_URL);
     assert.ok(['postgres:', 'postgresql:'].includes(url.protocol));
     assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname) && url.pathname === '/postgres' && !url.search);
     for (const service of ['admin', 'inventory', 'booking', 'payment', 'user']) await verify(service, url);
}

main().catch(error => {
     console.error(error.message);
     process.exitCode = 1;
});
