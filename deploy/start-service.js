// Run migrations before the process starts accepting work.
const { existsSync } = require('node:fs');
const { execFileSync } = require('node:child_process');

if (existsSync('prisma.config.ts')) {
     execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], {
          stdio: 'inherit', timeout: 120000,
     });
}
require('./service/src/index');
