const { setTimeout: delay } = require('node:timers/promises');
const { kafka } = require('../admin-service/src/config/kafka');
const { KAFKA_TOPICS } = require('../shared/constants/kafka-topics');

const prepare = async () => {
     const admin = kafka.admin();
     try {
          await admin.connect();
          const existing = new Set(await admin.listTopics());
          const missing = Object.values(KAFKA_TOPICS).filter(topic => !existing.has(topic));
          if (missing.length) await admin.createTopics({
               waitForLeaders: true,
               topics: missing.map(topic => ({
                    topic, numPartitions: 1, replicationFactor: 1,
               })),
          });
     } finally {
          await admin.disconnect();
     }

     for (let attempt = 0; attempt < 60; attempt++) {
          try {
               const response = await fetch('http://localhost:9200/_cluster/health', {
                    signal: AbortSignal.timeout(3000),
               });
               if (response.ok && ['green', 'yellow'].includes((await response.json()).status)) return;
          } catch {
               // Elasticsearch may accept TCP before the cluster is ready.
          }
          await delay(2000);
     }
     throw new Error('Elasticsearch did not become ready');
};

prepare().catch(error => {
     console.error(error.message);
     process.exitCode = 1;
});
