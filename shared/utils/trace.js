const { requestId, withRequestId } = require('./requestLog');

function trace(kind, operation, started, failed = false) {
     if (!process.env.TRIVIO_LOCAL_SERVICE) return;
     const ms = Math.round(performance.now() - started);
     console.log(JSON.stringify({ kind, operation, ms, failed, requestId: requestId() }));
}

function reportCall(service, method, started, status) {
     trace('outbound', method.toUpperCase() + ' -> ' + service + ' ' + (status || 'unreachable'),
          started, !status || status >= 400);
}

async function outbound(service, method, call) {
     const started = performance.now();
     try {
          const result = await call();
          reportCall(service, method, started, result.status);
          return result;
     } catch (error) {
          reportCall(service, method, started, error.response?.status);
          throw error;
     }
}

function attachRequestId(client, service) {
     client.interceptors.request.use(options => {
          options.traceStart = performance.now();
          const id = requestId();
          if (id) options.headers['x-request-id'] = id;
          return options;
     });
     client.interceptors.response.use(response => {
          reportCall(service, response.config.method, response.config.traceStart, response.status);
          return response;
     }, error => {
          if (error.config?.method) reportCall(service, error.config.method, error.config.traceStart, error.response?.status);
          throw error;
     });
}

async function sendEvent(producer, batch) {
     return withRequestId(requestId(), async () => {
          const started = performance.now();
          const messages = batch.messages.map(message => ({
               ...message, headers: { ...message.headers, 'x-request-id': requestId() },
          }));
          try {
               const result = await producer.send({ ...batch, messages });
               trace('kafka', 'Publish ' + batch.topic, started);
               return result;
          } catch (error) {
               trace('kafka', 'Publish ' + batch.topic, started, true);
               throw error;
          }
     });
}

function traceDatabase(client) {
     if (!process.env.TRIVIO_LOCAL_SERVICE) return client;
     return client.$extends({
          query: {
               async $allOperations({ model, operation, args, query }) {
                    const started = performance.now();
                    // Never include query text, parameters or returned rows.
                    const name = (model || 'database') + '.' + operation;
                    try {
                         const result = await query(args);
                         trace('database', name, started);
                         return result;
                    } catch (error) {
                         trace('database', name, started, true);
                         throw error;
                    }
               },
          },
     });
}

module.exports = { trace, outbound, attachRequestId, sendEvent, traceDatabase };
