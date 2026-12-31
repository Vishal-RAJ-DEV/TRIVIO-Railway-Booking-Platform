// Test process only. No production module imports this file.
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const { randomUUID } = require('node:crypto');

const local = createRequire(resolve('package.json'));
const { TEST_RUN, NODE_ENV, TEST_SERVICE } = process.env;
assert.ok(process.send && NODE_ENV === 'development' && /^trivio_[a-f0-9]{16}$/.test(TEST_RUN));
process.on('disconnect', () => process.exit(1));

if (['user', 'booking', 'payment'].includes(TEST_SERVICE)) {
     const database = new URL(process.env.DATABASE_URL);
     assert.ok(['localhost', '127.0.0.1'].includes(database.hostname));
     assert.equal(database.pathname, '/' + TEST_RUN + '_' + TEST_SERVICE);
}

// All test events use disposable topics. Consumers get independent group offsets.
const { KAFKA_TOPICS } = require('../../shared/constants/kafka-topics');
for (const key of Object.keys(KAFKA_TOPICS)) KAFKA_TOPICS[key] = TEST_RUN + '.' + KAFKA_TOPICS[key];
if (['booking', 'notification'].includes(TEST_SERVICE)) {
     const { Kafka } = local('kafkajs');
     const consumer = Kafka.prototype.consumer;
     Kafka.prototype.consumer = function (options) {
          return consumer.call(this, { ...options, groupId: TEST_RUN + '-' + TEST_SERVICE });
     };
}

if (TEST_SERVICE === 'payment') {
     // Keep the real order, signature, callback, refund and persistence code.
     // Only replace the external provider's outbound SDK calls.
     const gateway = local('./src/services/gateways/gateway.factory').getGateway();
     assert.equal(gateway.keyId, 'rzp_test_' + TEST_RUN);
     const orders = new Map();
     gateway.client = {
          orders: {
               create: async body => {
                    const id = 'order_' + randomUUID();
                    orders.set(id, body);
                    return { ...body, id, status: 'created' };
               },
          },
          payments: {
               fetch: async id => {
                    const order_id = id.slice(4);
                    const { currency, amount } = orders.get(order_id);
                    return { id, order_id, currency, amount, status: 'captured', method: 'netbanking' };
               },
               refund: async (payment_id, { amount }) => {
                    assert.ok(orders.has(payment_id.slice(4)));
                    return { id: 'rfnd_' + randomUUID(), payment_id, amount, status: 'created' };
               },
          },
     };
}
if (TEST_SERVICE === 'notification') {
     local('@sendgrid/mail').send = async msg => {
          assert.ok(msg.to.endsWith('@example.invalid'));
          assert.ok(msg.html.length > 50);
          process.send({ kind: 'mail', subject: msg.subject });
     };
}
local('./src/index.js');
