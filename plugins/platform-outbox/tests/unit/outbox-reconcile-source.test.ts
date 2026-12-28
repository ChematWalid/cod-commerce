import type { TenantScope } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { OutboxConsumerRegistry } from '../../application/consumer-registry';
import { type DueDeliveryJob, OutboxReconcileSource } from '../../application/outbox-reconcile-source';
import type { DeliveryResult, OutboxDueScanPort, OutboxEnvironment, OutboxPorts } from '../../application/ports';
import type { OutboxDeliveryKey } from '../../domain/outbox-event';

const AT = new Date('2026-12-28T10:00:00.000Z');
const jobOf = (outboxId: string, consumer: string): DueDeliveryJob => ({
  queue: 'order-effects',
  data: { jobId: `od-${outboxId}`, outboxId, createdAt: AT.toISOString(), businessId: '1', consumer },
  attempts: 8,
  stuckSince: AT,
  nextAttemptAt: null,
});

function sourceOver(finish: (key: OutboxDeliveryKey) => Promise<boolean>) {
  const ends: [string, DeliveryResult][] = [];
  const errors: string[] = [];
  const ports = {
    scopes: { plain: <T>(_id: string, work: (scope: TenantScope) => Promise<T>) => work({} as TenantScope) },
    store: { finishDelivery: (_scope: TenantScope, key: OutboxDeliveryKey) => finish(key) },
  } as unknown as OutboxPorts;
  const environment = {
    logger: { error: (message: string) => errors.push(message), warn: () => undefined },
    clock: { now: () => AT.getTime() },
    meter: { delivered: (consumer: string, result: DeliveryResult) => ends.push([consumer, result]) },
  } as unknown as OutboxEnvironment;
  const source = new OutboxReconcileSource({} as OutboxDueScanPort, ports, {} as OutboxConsumerRegistry, environment);
  return { source, ends, errors };
}

describe('deliveries whose last attempt never came back', () => {
  it('are counted failed, once each, under their consumer', async () => {
    const { source, ends, errors } = sourceOver(() => Promise.resolve(true));

    await source.markExhausted([jobOf('1', 'capi'), jobOf('2', 'inventory-orders')], AT);

    expect(ends).toEqual([
      ['capi', 'failed'],
      ['inventory-orders', 'failed'],
    ]);
    expect(errors).toHaveLength(2);
  });

  it('are neither counted nor told when they ended meanwhile', async () => {
    const { source, ends, errors } = sourceOver(() => Promise.resolve(false));

    await source.markExhausted([jobOf('1', 'capi')], AT);

    expect([ends, errors]).toEqual([[], []]);
  });

  it('are not counted while their end cannot be saved, for the next run finds them again', async () => {
    const { source, ends, errors } = sourceOver(({ outboxId }) =>
      outboxId === '1' ? Promise.reject(new Error('away')) : Promise.resolve(true),
    );

    await source.markExhausted([jobOf('1', 'capi'), jobOf('2', 'capi')], AT);

    expect(ends).toEqual([['capi', 'failed']]);
    expect(errors[0]).toContain('could not be recorded');
  });
});
