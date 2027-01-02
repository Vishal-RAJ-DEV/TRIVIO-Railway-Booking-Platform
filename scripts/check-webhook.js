const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createHmac } = require('node:crypto');
const assert = require('node:assert/strict');
const { parse } = require('../payment-service/node_modules/dotenv');

const path = '/api/payments/webhooks/razorpay';
function testSecret(env = parse(readFileSync(join(__dirname, '../payment-service/.env')))) {
     if (!env.RAZORPAY_KEY_ID?.startsWith('rzp_test_') || !env.RAZORPAY_WEBHOOK_SECRET) {
          throw new Error('Configure Razorpay Test Mode and a webhook secret first');
     }
     return env.RAZORPAY_WEBHOOK_SECRET;
}

async function check(env) {
     const secret = testSecret(env);
     const body = '{ "event": "trivio.probe", "payload": {} }\n';
     const signature = createHmac('sha256', secret).update(body).digest('hex');
     for (const [content, value, status] of [[body, signature, 200], [body.trim(), signature, 400], [body, '', 400]]) {
          const headers = { 'content-type': 'application/json' };
          if (value) headers['x-razorpay-signature'] = value;
          const response = await fetch('http://127.0.0.1:4000' + path, {
               method: 'POST', headers, body: content, redirect: 'error', signal: AbortSignal.timeout(10000),
          });
          assert.equal(response.status, status);
          if (status === 200) assert.equal((await response.json()).status, 'ignored');
     }
     console.log('Signed, changed and unsigned webhook checks passed.');
}

if (require.main === module) check().catch(error => {
     console.error(error.message);
     process.exitCode = 1;
});

module.exports = { path, testSecret, check };
