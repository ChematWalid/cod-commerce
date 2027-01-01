import { toBusinessId } from '@cod/shared';
import { OUTBOX_RETRY_WINDOW_MS } from '../domain/constants';
import { OutboxDeliveryNotFailedError } from '../domain/errors';
import type { OutboxDeliveryKey } from '../domain/outbox-event';
import type { OutboxConsumerRegistry } from './consumer-registry';
import type { OutboxEnvironment, OutboxPorts } from './ports';

/** Puts one failed delivery back, with all its attempts; the job reconciler queues it within minutes. */
export class OutboxRetry {
  constructor(
    private readonly ports: OutboxPorts,
    private readonly registry: OutboxConsumerRegistry,
    private readonly environment: OutboxEnvironment,
  ) {}

  async retry(businessId: string, delivery: Omit<OutboxDeliveryKey, 'createdAt'>): Promise<void> {
    this.registry.get(delivery.consumer);
    const now = this.environment.clock.now();
    const times = { since: new Date(now - OUTBOX_RETRY_WINDOW_MS), at: new Date(now) };
    const isReopened = await this.ports.scopes.plain(toBusinessId(businessId), (scope) =>
      this.ports.store.reopenFailed(scope, delivery, times),
    );
    if (!isReopened) throw new OutboxDeliveryNotFailedError(delivery.outboxId, delivery.consumer);
  }
}
