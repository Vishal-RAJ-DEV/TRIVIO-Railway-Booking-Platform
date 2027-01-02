// Preloaded only by start-local.ps1. The service itself owns the streams, so
// stopping its recorded PID also stops its log writer without orphan processes.
const { resolve } = require('node:path');
const { stripVTControlCharacters } = require('node:util');
const { requestId } = require('../shared/utils/requestLog');
const { rollingLog } = require('../shared/utils/rollingLog');

const service = process.env.TRIVIO_LOCAL_SERVICE;
if (!/^(api-gateway|frontend|[a-z]+-service)$/.test(service)) throw Error('Missing local service name');
const file = resolve(__dirname, '../logs', service);
const originalError = process.stderr.write.bind(process.stderr);
function capture(stream, suffix) {
     const log = rollingLog(file + suffix);
     let warned = false;
     stream.write = (chunk, encoding, callback) => {
          if (typeof encoding === 'function') callback = encoding;
          try {
               const text = stripVTControlCharacters(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString()).trimEnd();
               if (text) log.append(JSON.stringify({ time: Date.now(), requestId: requestId(), text }) + '\n');
               warned = false;
          } catch {
               if (!warned) originalError('TRIVIO could not write logs. Check disk space and file permissions.\n');
               warned = true;
          }
          if (callback) process.nextTick(callback);
          return true;
     };
}
capture(process.stdout, '.log');
capture(process.stderr, '.error.log');
process.on('uncaughtExceptionMonitor', error => console.error(error.stack || error.message));
