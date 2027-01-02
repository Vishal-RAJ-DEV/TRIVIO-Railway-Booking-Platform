// One-shot infrastructure check. Do not reset topics or search indices.
const { setTimeout: delay } = require('node:timers/promises');
const { kafka } = require('./service/src/config/kafka');
const { KAFKA_TOPICS } = require('./shared/constants/kafka-topics');

async function prepare() {
     const admin = kafka.admin();
     try {
          await admin.connect();
          const existing = new Set(await admin.listTopics());
          const topics = Object.values(KAFKA_TOPICS).filter(topic => !existing.has(topic));
          if (topics.length) await admin.createTopics({
               waitForLeaders: true, topics: topics.map(topic => ({ topic, numPartitions: 1 })),
          });
     } finally {
          await admin.disconnect();
     }
     for (let i = 0; i < 60; i++) {
          try {
               const res = await fetch(new URL('/_cluster/health', process.env.ELASTICSEARCH_URL), {
                    signal: AbortSignal.timeout(4000),
               });
               if (res.ok && ['green', 'yellow'].includes((await res.json()).status)) return;
          } catch {
               // Search may still be starting.
          }
          await delay(2000);
     }
     throw new Error('Search cluster unavailable');
}

prepare().catch(error => {
     console.error(error.message);
     process.exitCode = 1;
});
