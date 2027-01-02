// Host-side checks. Keep request bodies, Docker diagnostics and credentials out of reports.
const { readFileSync, appendFileSync, mkdirSync, renameSync, statSync } = require('node:fs');
const { resolve } = require('node:path');
const { get } = require('node:https');
const { compose } = require('./launch');

function serviceIssues(expected, output) {
     const rows = output.trim().split(/\r?\n/).map(line => line.split('|'));
     return expected.filter(name => {
          const matches = rows.filter(row => row[0] === name);
          if (matches.length !== 1) return true;
          const [, state, health, code] = matches[0];
          return name === 'prepare' ? state !== 'exited' || code !== '0'
               : state !== 'running' || health !== 'healthy';
     }).map(name => 'service/' + name);
}

function probe(origin, ca, request = get) {
     return new Promise(resolveProbe => {
          const start = Date.now();
          const req = request(new URL('/api/users/user/profile', origin), {
               ca, family: ca ? 4 : undefined, signal: AbortSignal.timeout(10000),
               headers: { Origin: origin }, agent: false,
          }, res => {
               const expiry = Date.parse(res.socket.getPeerCertificate().valid_to);
               const issues = [];
               if (res.statusCode !== 401 || res.headers['access-control-allow-origin'] !== origin) {
                    issues.push('gateway/anonymous-profile');
               }
               if (!Number.isFinite(expiry) || expiry - Date.now() <= 7 * 86400000) issues.push('tls/expiry');
               res.resume();
               resolveProbe({ issues, latencyMs: Date.now() - start });
          });
          req.on('error', () => resolveProbe({ issues: ['gateway/https'] }));
     });
}

async function check(mode) {
     const { config, demo, run } = compose(mode);
     const origin = config.PUBLIC_ORIGIN;
     if (new URL(origin).protocol !== 'https:' || new URL(origin).origin !== origin ||
          (demo && origin !== 'https://localhost:8443')) throw Error('Invalid origin');
     const ca = demo ? readFileSync(resolve(__dirname, '../tmp/deploy-demo/tls/fullchain.pem')) : undefined;
     const issues = [];
     try {
          const expected = run(['config', '--services'], true).trim().split(/\r?\n/);
          const rows = run(['ps', '--all', '--format', '{{.Service}}|{{.State}}|{{.Health}}|{{.ExitCode}}'], true);
          issues.push(...serviceIssues(expected, rows));
     } catch {
          issues.push('compose/unavailable');
     }
     const result = await probe(origin, ca);
     return { issues: issues.concat(result.issues), latencyMs: result.latencyMs };
}

function record(file, result, limit = 1024 * 1024) {
     let previous;
     if (statSync(file, { throwIfNoEntry: false })?.size) {
          previous = JSON.parse(readFileSync(file, 'utf8').trim().split('\n').at(-1));
          if (statSync(file).size >= limit) renameSync(file, file + '.1');
     }
     const status = result.issues.length ? 'alert' : previous?.status === 'alert' ? 'recovered' : 'ok';
     const event = { at: new Date().toISOString(), status, ...result };
     appendFileSync(file, JSON.stringify(event) + '\n', { mode: 0o600 });
     return event;
}

async function main(mode) {
     if (!['demo', 'staging'].includes(mode)) throw Error('Expected demo or staging');
     const dir = resolve(__dirname, '../logs');
     mkdirSync(dir, { recursive: true });
     const result = await check(mode).catch(() => ({ issues: ['monitor/configuration'] }));
     const event = record(resolve(dir, 'monitor-' + mode + '.jsonl'), result);
     if (event.status === 'alert') {
          console.error(JSON.stringify(event));
          process.exitCode = 1;
     } else console.log(JSON.stringify(event));
}

if (require.main === module) main(process.argv[2]).catch(() => {
     console.error('Monitor failed. Check mode (demo or staging) and log directory permissions.');
     process.exitCode = 2;
});
module.exports = { serviceIssues, record, probe };
