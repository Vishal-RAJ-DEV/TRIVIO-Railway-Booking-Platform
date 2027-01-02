// Temporary loopback target for a Test Mode tunnel. Forward only verified JSON.
const http = require('node:http');
const { createHmac, timingSafeEqual } = require('node:crypto');
const { path, testSecret } = require('./check-webhook');

function createRelay(env) {
     const secret = testSecret(env);
     const server = http.createServer(async (req, res) => {
          const finish = status => res.writeHead(status).end();
          if (req.method !== 'POST' || req.url !== path) return finish(404);
          if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) return finish(415);
          const signature = req.headers['x-razorpay-signature'];
          if (!/^[a-f0-9]{64}$/i.test(signature || '')) return finish(403);
          try {
               const chunks = [];
               let size = 0;
               for await (const chunk of req) {
                    size += chunk.length;
                    if (size > 102400) return finish(413);
                    chunks.push(chunk);
               }
               const body = Buffer.concat(chunks);
               const expected = createHmac('sha256', secret).update(body).digest();
               if (!timingSafeEqual(expected, Buffer.from(signature, 'hex'))) return finish(403);
               const response = await fetch('http://127.0.0.1:4000' + path, {
                    method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(4500),
                    headers: { 'content-type': 'application/json', 'x-razorpay-signature': signature },
               });
               await response.body?.cancel();
               console.log('Signed webhook forwarded, HTTP ' + response.status);
               finish(response.status);
          } catch {
               finish(502);
          }
     });
     server.requestTimeout = 10000;
     return server;
}

if (require.main === module) createRelay().listen(4010, '127.0.0.1');
module.exports = { createRelay };
