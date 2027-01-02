const { randomUUID } = require('node:crypto');
const { AsyncLocalStorage } = require('node:async_hooks');

const context = new AsyncLocalStorage();
const routes = new Map();
const requestId = () => context.getStore();
function withRequestId(value, callback) {
     const id = Buffer.isBuffer(value) ? value.toString() : value;
     return context.run(typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id) ? id : randomUUID(), callback);
}
const snapshot = () => Array.from(routes, ([route, row]) => ({
     route, requests: row.requests, errors: row.errors, throttled: row.throttled,
     averageMs: Math.round(row.ms / row.requests), maxMs: row.maxMs,
}));

function requestLog(logger, gateway = false) {
     return (req, res, next) => {
          const supplied = req.headers['x-request-id'];
          const id = !gateway && typeof supplied === 'string' && /^[a-f0-9-]{36}$/.test(supplied)
               ? supplied : randomUUID();
          req.headers['x-request-id'] = id;
          res.setHeader('X-Request-Id', id);
          const start = performance.now();
          res.once('finish', () => {
               // Only include registered route templates. Never log query strings, path values or bodies.
               const path = req.route?.path;
               const route = typeof path === 'string' ? req.method + ' ' + path : 'unmatched';
               const ms = Math.round(performance.now() - start);
               const status = res.statusCode;
               if (gateway) {
                    const row = routes.get(route) || { requests: 0, errors: 0, throttled: 0, ms: 0, maxMs: 0 };
                    row.requests++;
                    row.errors += Number(status >= 500);
                    row.throttled += Number(status === 429);
                    row.ms += ms;
                    row.maxMs = Math.max(row.maxMs, ms);
                    routes.set(route, row);
               }
               logger.info(JSON.stringify({ requestId: id, route, status, ms }));
          });
          context.run(id, next);
     };
}

module.exports = { requestLog, requestId, withRequestId, snapshot };
