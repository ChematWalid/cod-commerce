import { OutboxRetry } from '@cod/plugin-platform-outbox';
import { isSnowflake } from '@cod/shared';
import { bootstrapWorker, DefaultLogger, Logger } from '@vendure/core';
import { loadEnv } from './config/env';
import { buildVendureConfig } from './config/vendure-config';

const LOG_CONTEXT = 'outbox-retry';

async function main([outboxId = '', consumer = '', businessId = '']: readonly string[]): Promise<void> {
  Logger.useLogger(new DefaultLogger());
  if (!isSnowflake(outboxId) || consumer === '' || !isSnowflake(businessId)) {
    throw new Error('Usage: main-outbox-retry <outbox id> <consumer> <business id>');
  }
  const worker = await bootstrapWorker(buildVendureConfig(loadEnv(), 'migrate'));
  try {
    await worker.app.get(OutboxRetry).retry(businessId, { outboxId, consumer });
    process.stdout.write(`${JSON.stringify({ event: 'outbox.retry.reopened', outboxId, consumer, businessId })}\n`);
  } finally {
    await worker.app.close();
  }
}

main(process.argv.slice(2)).then(
  () => process.exit(0),
  (error: unknown) => {
    Logger.error(error instanceof Error ? error.message : String(error), LOG_CONTEXT);
    process.exit(1);
  },
);
