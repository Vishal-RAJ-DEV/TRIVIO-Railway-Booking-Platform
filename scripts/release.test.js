const test = require('node:test');
const assert = require('node:assert/strict');
const { verifyFiles } = require('./release');

const files = ['frontend/test/checkout-browser.mjs', 'scripts/test-local-journey.js',
          'START_HERE.md', 'scripts/start-local.ps1', 'scripts/local-process.ps1', 'scripts/stop-local.ps1',
          'scripts/local-output.js', 'scripts/monitor-local.ps1', 'scripts/monitor-local.js',
          'shared/utils/rollingLog.js', 'shared/utils/trace.js',
     'frontend/package-lock.json', 'api-gateway/package-lock.json',
          '.dockerignore', 'compose.demo.yml', 'compose.deploy.yml', 'deploy/init-demo.sql',
          'deploy/service.Dockerfile', 'deploy/web.Dockerfile', 'deploy/nginx.conf',
          'deploy/demo.js', 'deploy/launch.js', 'deploy/prepare.js', 'deploy/start-service.js',
          'deploy/monitor.js', 'deploy/smoke.js', 'deploy/staging.example', 'frontend/.env.example'];
for (const service of ['admin', 'booking', 'inventory', 'payment', 'user']) {
     const folder = service + '-service/prisma/migrations/';
     files.push(folder + 'migration_lock.toml', folder + 'initial/migration.sql');
}

test('release requires a paired browser suite, deployment files and migrations for all five stores', () => {
     verifyFiles(files);
     for (const missing of files.filter(path => path !== 'frontend/.env.example')) {
          assert.throws(() => verifyFiles(files.filter(path => path !== missing)), /Missing/);
     }
});

test('release blocks local configuration, key files, logs and generated directories', () => {
     for (const path of ['.env', 'user-service/.env.local', 'keys.env', 'local.pem',
          'frontend/dist/index.html', 'tmp/data', 'logs/run.log', 'api-gateway/node_modules/module.js']) {
          assert.throws(() => verifyFiles([...files, path]), /Unexpected local file/);
     }
});

test('a standalone checkout packages only HEAD and refuses to overwrite its archive', t => {
     const fs = require('node:fs');
     const path = require('node:path');
     const { execFileSync } = require('node:child_process');
     const { createHash } = require('node:crypto');
     const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'trivio-release-'));
     t.after(() => fs.rmSync(root, { recursive: true, force: true }));
     const options = { cwd: root, encoding: 'utf8', stdio: 'pipe' };
     const git = (...args) => execFileSync('git', args, options).trim();
     const run = () => execFileSync(process.execPath, ['scripts/release.js'], options);
     git('init', '-q');
     for (const file of files) {
          const target = path.join(root, file);
          fs.mkdirSync(path.dirname(target), { recursive: true });
          fs.writeFileSync(target, 'fixture');
     }
     fs.copyFileSync(require.resolve('./release'), path.join(root, 'scripts/release.js'));
     git('add', '-f', '.');
     git('-c', 'user.name=TRIVIO test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture');
     const head = git('rev-parse', 'HEAD');
     const tree = git('rev-parse', 'HEAD^{tree}');
     fs.writeFileSync(path.join(root, '.env'), 'local-only');
     fs.writeFileSync(path.join(root, files[0]), 'uncommitted');
     run();
     const base = path.join(root, 'tmp/releases/trivio-' + tree.slice(0, 12));
     const sha256 = createHash('sha256').update(fs.readFileSync(base + '.zip')).digest('hex');
     assert.deepEqual(JSON.parse(fs.readFileSync(base + '.json', 'utf8')), {
          backend: head, frontend: head, tree, files: files.length + 1, sha256,
     });
     assert.throws(run, /Release already exists/);
     assert.equal(git('rev-parse', 'HEAD'), head);
});
