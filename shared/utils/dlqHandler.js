const { setTimeout: delay } = require('node:timers/promises');
const { withRequestId } = require('./requestLog');
const { trace, sendEvent } = require('./trace');
const { DLQ_MAX_RETRIES } = require('../constants/kafka-topics');

// Retry in the partition handler so transient failures do not require a consumer restart.
function withDLQ(producer, dlqTopic, logger, handler) {
     return packet => withRequestId(packet.message.headers?.['x-request-id'], () => consume(packet));

     async function consume({ topic, partition, message, heartbeat }) {
          const context = { topic, partition, offset: message.offset };
          let parsedValue;
          try {
               parsedValue = JSON.parse(message.value.toString());
          } catch {
               return park('INVALID_JSON');
          }
          for (let attempt = 1; attempt <= DLQ_MAX_RETRIES; attempt++) {
               const started = performance.now();
               try {
                    await handler({ topic, partition, message, parsedValue });
                    trace('kafka', 'Consume ' + topic, started);
                    return;
               } catch {
                    trace('kafka', 'Consume ' + topic, started, true);
                    logger.error('Kafka handler failed', { ...context, attempt });
                    if (attempt === DLQ_MAX_RETRIES) return park('HANDLER_FAILED');
                    await delay(100 * 2 ** (attempt - 1));
                    await heartbeat?.();
               }
          }

          async function park(reason) {
               // Propagate publish failures to KafkaJS. Never acknowledge a lost message.
               try {
                    await sendEvent(producer, {
                         topic: dlqTopic,
                         messages: [{
                              key: message.key,
                              value: message.value,
                              headers: {
                                   ...message.headers,
                                   'dlq-original-topic': topic,
                                   'dlq-original-partition': String(partition),
                                   'dlq-original-offset': message.offset,
                                   'dlq-error': reason,
                                   'dlq-timestamp': new Date().toISOString(),
                              },
                         }],
                    });
                    logger.info('Message sent to ' + dlqTopic, context);
               } catch (error) {
                    logger.error('Dead-letter publish failed for ' + dlqTopic, context);
                    throw error;
               }
          }
     }
}

module.exports = { withDLQ };
