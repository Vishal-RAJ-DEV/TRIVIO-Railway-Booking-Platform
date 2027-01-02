// Package committed sources only. Leave both input branches and the working tree alone.
const { execFileSync } = require('node:child_process');
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { createHash } = require('node:crypto');

function verifyFiles(paths) {
     const required = ['frontend/test/checkout-browser.mjs', 'scripts/test-local-journey.js',
          'START_HERE.md', 'scripts/start-local.ps1', 'scripts/local-process.ps1', 'scripts/stop-local.ps1',
          'scripts/local-output.js', 'scripts/monitor-local.ps1', 'scripts/monitor-local.js',
          'shared/utils/rollingLog.js', 'shared/utils/trace.js',
          'frontend/package-lock.json', 'api-gateway/package-lock.json',
          '.dockerignore', 'compose.demo.yml', 'compose.deploy.yml', 'deploy/init-demo.sql',
          'deploy/service.Dockerfile', 'deploy/web.Dockerfile', 'deploy/nginx.conf',
          'deploy/demo.js', 'deploy/launch.js', 'deploy/prepare.js', 'deploy/start-service.js',
          'deploy/monitor.js', 'deploy/smoke.js', 'deploy/staging.example'];
     for (const service of ['admin', 'booking', 'inventory', 'payment', 'user']) {
          const folder = service + '-service/prisma/migrations/';
          required.push(folder + 'migration_lock.toml');
          if (!paths.some(path => path.startsWith(folder) && path.endsWith('/migration.sql'))) {
               throw new Error('Missing migrations for ' + service);
          }
     }
     for (const path of required) {
          if (!paths.includes(path)) throw new Error('Missing ' + path);
     }
     for (const path of paths) {
          if (/(^|\/)(node_modules|logs|tmp|dist)\//i.test(path) ||
               /(^|\/)\.env(?!\.example$)(\.|$)|\.(pem|key|pfx|env|log)$/i.test(path)) {
               throw new Error('Unexpected local file in release: ' + path);
          }
     }
}

function packageRelease(backendRef = 'HEAD', uiRef) {
     const root = resolve(__dirname, '..');
     const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trimEnd();
     const commit = ref => git('rev-parse', '--verify', '--end-of-options', ref + '^{commit}');
     if (git('rev-parse', '--show-prefix')) throw new Error('Run from a TRIVIO Git checkout');
     const backend = commit(backendRef);
     const frontend = uiRef ? commit(uiRef) : backend;
     let tree = git('rev-parse', backend + '^{tree}');
     if (frontend !== backend) {
          tree = git('merge-tree', '--write-tree', backend, frontend);
          // Reject unrelated changes across the branch boundary even when Git can merge them.
          git('diff', '--exit-code', '--quiet', backend, tree, '--', '.', ':(exclude)frontend');
          git('diff', '--exit-code', '--quiet', frontend, tree, '--', 'frontend');
     }
     const files = git('ls-tree', '-rz', '--name-only', tree).split('\0').filter(Boolean);
     verifyFiles(files);

     const dir = resolve(root, 'tmp', 'releases');
     mkdirSync(dir, { recursive: true });
     const base = resolve(dir, 'trivio-' + tree.slice(0, 12));
     const archive = base + '.zip';
     if (existsSync(archive) || existsSync(base + '.json')) throw new Error('Release already exists at ' + base);
     const timestamp = git('show', '-s', '--format=%ct', backend);
     git('archive', '--format=zip', '--mtime=@' + timestamp, '--prefix=trivio/', '--output=' + archive, tree);
     const sha256 = createHash('sha256').update(readFileSync(archive)).digest('hex');
     const manifest = { backend, frontend, tree, files: files.length, sha256 };
     writeFileSync(base + '.json', JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
     console.log(archive);
     console.log(manifest);
}

if (require.main === module) {
     packageRelease(process.argv[2], process.argv[3]);
}
module.exports = { verifyFiles };
