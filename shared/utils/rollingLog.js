const fs = require('node:fs');
const { dirname } = require('node:path');
const { gzipSync } = require('node:zlib');
const { Writable } = require('node:stream');

const maxBytes = 10 * 1024 * 1024;
const maxAge = 7 * 24 * 60 * 60 * 1000;

// Each stream has one owner. Keep the active file and up to four gzip archives.
// Publish a complete archive before retiring the original file.
function rollingLog(file, limit = maxBytes) {
     fs.mkdirSync(dirname(file), { recursive: true });
     const temp = file + '.pending';
     const archive = index => file + '.' + index + '.gz';
     const stat = name => fs.statSync(name, { throwIfNoEntry: false });

     function rotate() {
          const source = stat(file);
          if (!source?.size) return;
          fs.writeFileSync(temp, gzipSync(fs.readFileSync(file), { level: 1 }), { mode: 0o600 });
          fs.utimesSync(temp, source.mtime, source.mtime);
          for (let i = 3; i > 0; i--) {
               if (stat(archive(i))) fs.renameSync(archive(i), archive(i + 1));
          }
          fs.renameSync(temp, archive(1));
          fs.unlinkSync(file);
     }

     function prune() {
          const cutoff = Date.now() - maxAge;
          for (const name of [file, ...[1, 2, 3, 4].map(archive)]) {
               if (stat(name)?.mtimeMs < cutoff) fs.unlinkSync(name);
          }
          const active = stat(file);
          if (active && (active.size >= limit || active.birthtimeMs < cutoff)) rotate();
     }

     // A killed writer may have left a partial archive. The original is still intact.
     if (stat(temp)) fs.unlinkSync(temp);
     prune();
     const timer = setInterval(pruneSafely, 60 * 60 * 1000);
     timer.unref();
     function pruneSafely() {
          try { prune(); } catch { /* Retry a locked file on the next maintenance pass. */ }
     }

     function append(line) {
          if (Buffer.byteLength(line) > limit) line = '[oversized entry omitted]\n';
          if ((stat(file)?.size || 0) + Buffer.byteLength(line) > limit) rotate();
          fs.appendFileSync(file, line, { mode: 0o600 });
     }
     return { append, prune, close: () => clearInterval(timer) };
}

function rollingStream(file) {
     const log = rollingLog(file);
     return new Writable({
          write(chunk, encoding, done) {
               try { log.append(chunk); done(); } catch (error) { done(error); }
          },
          destroy(error, done) { log.close(); done(error); },
     });
}

module.exports = { rollingLog, rollingStream };
