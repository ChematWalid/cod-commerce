import type { OutboxDelivery } from '@cod/plugin-platform-outbox';
import type { QueueName, TenantScope } from '@cod/shared';
import type { FinanceEventOutcome, FinanceEventSignals, FinanceEventSource } from './finance-event.signals';

export const FINANCE_EVENTS_QUEUE: QueueName = 'order-effects';

export interface HeardFinanceEvent {
  readonly signals: Pick<FinanceEventSignals, 'handled' | 'failed'>;
  readonly source: FinanceEventSource;
  readonly delivery: OutboxDelivery;
  readonly scope: TenantScope;
}

export async function handleFinanceEvent(
  { signals, source, delivery, scope }: HeardFinanceEvent,
  work: () => Promise<FinanceEventOutcome>,
): Promise<void> {
  try {
    await signals.handled(scope, source, await work());
  } catch (error: unknown) {
    signals.failed(source, delivery, error);
    throw error;
  }
}
