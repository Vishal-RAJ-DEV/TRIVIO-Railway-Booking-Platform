const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const { Kafka, logLevel } = createRequire(resolve(__dirname, '../admin-service/package.json'))('kafkajs');
const { withDLQ } = require('../shared/utils/dlqHandler');

test('local Kafka receives the parked record and continues with the next event', async t => {
     const run = 'trivio-test-' + randomUUID();
     const parked = run + '-dead';
     const kafka = new Kafka({ brokers: ['localhost:9093'], clientId: run, logLevel: logLevel.ERROR, retry: { retries: 3 } });
     const admin = kafka.admin();
     const producer = kafka.producer();
     const consumer = kafka.consumer({ groupId: run });
     const topics = [run, parked];
     await admin.connect();
     let created = false;
     t.after(async () => {
          await Promise.allSettled([consumer.disconnect(), producer.disconnect()]);
          try {
               if (created) await admin.deleteTopics({ topics });
          } finally { await admin.disconnect(); }
     });
     created = await admin.createTopics({
          waitForLeaders: true,
          topics: topics.map(topic => ({ topic, numPartitions: 1, replicationFactor: 1 })),
     });
     assert.ok(created);
     await producer.connect();
     await consumer.connect();
     await consumer.subscribe({ topics, fromBeginning: true });
     const attempts = [];
     let done;
     const ready = new Promise(resolve => { done = resolve; });
     let received;
     let continued = false;
     const consume = withDLQ(producer, parked, { info() {}, error() {} }, async ({ parsedValue }) => {
          attempts.push(parsedValue);
          if (parsedValue === 'transient' && attempts.length === 1) throw new Error('temporary');
          if (parsedValue === 'permanent') throw new Error('simulated failure');
          if (parsedValue === 'next') continued = true;
     });
     await consumer.run({ eachMessage: async event => {
          if (event.topic === parked) received = event.message;
          else await consume(event);
          if (received && continued) done();
     } });
     await producer.send({ topic: run, messages: ['transient', 'permanent', 'next'].map(name => ({ value: JSON.stringify(name) })) });
     let timeout;
     try {
          await Promise.race([ready, new Promise((_, reject) => {
               timeout = setTimeout(() => reject(new Error('Local Kafka verification timed out')), 45000);
          })]);
     } finally { clearTimeout(timeout); }
     assert.deepEqual(attempts, ['transient', 'transient', 'permanent', 'permanent', 'permanent', 'next']);
     assert.equal(JSON.parse(received.value.toString()), 'permanent');
     assert.equal(received.headers['dlq-original-topic'].toString(), run);
     assert.equal(received.headers['dlq-original-offset'].toString(), '1');
});
