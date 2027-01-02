const fs = require('node:fs');
const { join } = require('node:path');
const { stripVTControlCharacters } = require('node:util');
const { StringDecoder } = require('node:string_decoder');

function parse(service, line, stderr = false) {
     let text = line;
     let time = 0;
     let id;
     if (line.startsWith('{"time":')) {
          try {
               const row = JSON.parse(line);
               if (typeof row.text === 'string') {
                    text = row.text;
                    time = row.time;
                    id = row.requestId;
               }
          } catch { /* An older plain-text log can contain arbitrary output. */ }
     }
     text = stripVTControlCharacters(text).replace(/[\x00-\x1f\x7f]/g, ' ').trim();
     if (!time && /^\[?\d{4}-\d{2}-\d{2}/.test(text)) {
          time = Date.parse(text.startsWith('[') ? text.slice(1, text.indexOf(']')) : text.slice(0, 19)) || 0;
     }
     const error = stderr || /\[error\]|\berror:|"level":"ERROR"/i.test(text);
     const warning = /\[warn\]|\bwarning:|\bwarn:|"level":"WARN"/i.test(text);
     const start = text.search(/\{"(?:requestId|kind|route)":/);
     let event;
     if (start >= 0) {
          try { event = JSON.parse(text.slice(start)); } catch { /* Plain service message. */ }
     }
     const item = { service, time, id: event?.requestId || id, error, warning, text };
     if (event?.route && Number.isInteger(event.status)) {
          item.text = String(event.route) + '  ' + event.status;
          item.kind = 'http';
          item.error ||= event.status >= 400;
          item.ms = event.ms;
     } else if (['database', 'kafka', 'outbound'].includes(event?.kind)) {
          item.text = event.operation + (event.failed ? ' failed' : '');
          item.kind = event.kind;
          item.error ||= event.failed;
          item.ms = event.ms;
     } else {
          item.text = text.replace(/^\[[^\]]+\] \[\w+\] \[[^\]]+\]:\s*/, '').slice(0, 500);
     }
     return item;
}

function format(item, options) {
     if ((options.errorsOnly && !item.error) || (options.requestId && options.requestId !== item.id)) return;
     const slow = item.ms >= options.slowMs;
     const color = item.error ? 31 : item.warning || slow ? 33 : item.kind === 'database' ? 35
          : item.kind === 'kafka' ? 34 : ['http', 'outbound'].includes(item.kind) ? 32 : 37;
     const clock = item.time ? new Date(item.time).toTimeString().slice(0, 8) : '--:--:--';
     const name = item.service.replace('api-gateway', 'gateway').replace('-service', '').toUpperCase();
     const tag = item.kind === 'database' ? 'DB ' : item.kind === 'kafka' ? 'KAFKA ' : '';
     const level = item.error ? 'ERROR ' : item.warning ? 'WARN ' : '';
     const timing = Number.isFinite(item.ms) ? '  ' + item.ms + 'ms' + (slow ? ' SLOW' : '') : '';
     const line = '[' + clock + '] [' + name + '] ' + level + tag + item.text + timing + (item.id ? '  ' + item.id : '');
     return options.noColor ? line : '\x1b[' + color + 'm' + line + '\x1b[0m';
}

// Keep the old descriptor long enough to drain it when rotation replaces the path.
function reader(file, tail) {
     let fd, offset = 0, first = true, identity, pending = '', decoder;
     const buffer = Buffer.alloc(65536);
     function close() {
          if (fd !== undefined) fs.closeSync(fd);
          fd = undefined;
     }
     function drain(lines) {
          let bytes;
          while ((bytes = fs.readSync(fd, buffer, 0, buffer.length, offset)) > 0) {
               offset += bytes;
               const parts = (pending + decoder.write(buffer.subarray(0, bytes))).split('\n');
               pending = parts.pop();
               for (const part of parts) if (part.trim()) lines.push(part);
               // Keep startup memory proportional to the requested tail, even on busy services.
               if (first && lines.length > tail) lines.splice(0, lines.length - tail);
          }
     }
     function read() {
          const lines = [];
          const stat = fs.statSync(file, { throwIfNoEntry: false, bigint: true });
          if (fd !== undefined && (!stat || identity !== stat.ino || stat.size < offset)) {
               drain(lines);
               close();
          }
          if (stat && fd === undefined) {
               try { fd = fs.openSync(file, 'r'); } catch (error) {
                    if (error.code !== 'ENOENT') throw error;
                    return lines;
               }
               identity = fs.fstatSync(fd, { bigint: true }).ino;
               pending = '';
               decoder = new StringDecoder('utf8');
               offset = first && !tail ? fs.fstatSync(fd).size : 0;
          }
          if (fd !== undefined && (!stat || stat.size > offset)) drain(lines);
          first = false;
          return lines;
     }
     return { read, close };
}

function monitor(options) {
     options.noColor ||= !process.stdout.isTTY || !!process.env.NO_COLOR;
     const streams = options.services.flatMap(service => {
          if (!/^(api-gateway|frontend|[a-z]+-service)$/.test(service)) throw Error('Invalid service');
          return [false, true].map(stderr => {
               const file = join(__dirname, '../logs', service + (stderr ? '.error.log' : '.log'));
               return { service, stderr, ...reader(file, options.tail) };
          });
     });
     function poll() {
          const rows = streams.flatMap(stream => stream.read().map(line => parse(stream.service, line, stream.stderr)));
          for (const item of rows.sort((a, b) => a.time - b.time)) {
               const line = format(item, options);
               if (line) console.log(line);
          }
     }
     poll();
     if (options.once) streams.forEach(stream => stream.close());
     else {
          console.error('Watching ' + options.services.join(', ') + '. Ctrl+C stops only this monitor.');
          setInterval(poll, 350);
     }
}

if (require.main === module) monitor(JSON.parse(fs.readFileSync(0, 'utf8').replace(/^\uFEFF/, '')));
module.exports = { parse, format, reader };
