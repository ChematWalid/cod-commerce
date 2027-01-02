import { toBusinessId } from '@cod/shared';
import {
  OUTBOX_SWEEP_BATCH_SIZE,
  REMOVED_CONSUMER_BUDGET_MS,
  REMOVED_CONSUMER_ERROR,
  REMOVED_CONSUMER_QUIET_MS,
  UNKNOWN_CONSUMER,
} from '../domain/constants';
import type { OutboxConsumerRegistry } from './consumer-registry';
import type { OutboxDueScanPort, OutboxEnvironment, OutboxPorts, RemovedConsumerDelivery } from './ports';

export class RemovedConsumers {
  constructor(
    private readonly scan: Pick<OutboxDueScanPort, 'removedConsumerDeliveries'>,
    private readonly ports: Pick<OutboxPorts, 'store' | 'scopes'>,
    private readonly registry: Pick<OutboxConsumerRegistry, 'finalNames'>,
    private readonly environment: OutboxEnvironment,
  ) {}

  async end(now: Date): Promise<{ ended: number }> {
    const known = this.registry.finalNames();
    if (known.length === 0) return { ended: 0 };
    const untouchedSince = new Date(now.getTime() - REMOVED_CONSUMER_QUIET_MS);
    const deadline = this.environment.clock.now() + REMOVED_CONSUMER_BUDGET_MS;
    const limit = OUTBOX_SWEEP_BATCH_SIZE;
    let ended = 0;
    let after: RemovedConsumerDelivery | undefined;
    do {
      const batch = await this.scan.removedConsumerDeliveries({ known, untouchedSince, limit, after });
      for (const delivery of batch) {
        if (this.environment.clock.now() >= deadline) return { ended };
        if (await this.endOne(delivery, untouchedSince, now)) ended += 1;
      }
      after = batch.length < limit ? undefined : batch.at(-1);
    } while (after !== undefined);
    return { ended };
  }

  private async endOne(delivery: RemovedConsumerDelivery, untouchedSince: Date, now: Date): Promise<boolean> {
    const { businessId, outboxId, consumer } = delivery;
    const ids = { businessId, outboxId, consumer };
    const outcome = { status: 'failed', lastError: REMOVED_CONSUMER_ERROR, untouchedSince } as const;
    try {
      const ended = await this.ports.scopes.plain(toBusinessId(businessId), (scope) =>
        this.ports.store.finishDelivery(scope, delivery, outcome, now),
      );
      if (!ended) return false;
      this.environment.meter?.delivered(UNKNOWN_CONSUMER, outcome.status);
      this.logged('outbox.delivery.consumer_unknown', ids);
      return true;
    } catch (error: unknown) {
      const errorClass = error instanceof Error ? error.name : typeof error;
      this.logged('outbox.delivery.end_failed', { ...ids, errorClass });
      return false;
    }
  }

  private logged(event: string, fields: object): void {
    this.environment.logger.error(JSON.stringify({ event, ...fields }));
  }
}
