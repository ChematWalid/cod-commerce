import type { TenantScope } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { OutboxConsumerRegistry } from '../../application/consumer-registry';
import { type DueDeliveryJob, OutboxReconcileSource } from '../../application/outbox-reconcile-source';
import type {
  DeliveryResult,
  DueDeliveryRow,
  OutboxDueScanPort,
  OutboxEnvironment,
  OutboxPorts,
} from '../../application/ports';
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
  it('are counted failed under their consumer', async () => {
    const { source, ends, errors } = sourceOver(() => Promise.resolve(true));

    const ended = await source.markExhausted(jobOf('2', 'inventory-orders'), AT);

    expect(ended).toBe(true);
    expect(ends).toEqual([['inventory-orders', 'failed']]);
    expect(errors).toHaveLength(1);
  });

  it('are neither counted nor told when they ended meanwhile', async () => {
    const { source, ends, errors } = sourceOver(() => Promise.resolve(false));

    const ended = await source.markExhausted(jobOf('1', 'capi'), AT);

    expect([ended, ends, errors]).toEqual([false, [], []]);
  });

  it('are not counted while their end cannot be saved, for the next run finds them again', async () => {
    const { source, ends } = sourceOver(() => Promise.reject(new Error('away')));

    await expect(source.markExhausted(jobOf('1', 'capi'), AT)).rejects.toThrow('away');

    expect(ends).toEqual([]);
  });
});

describe('open deliveries whose consumer is unknown here', () => {
  it('are passed over with one warning per consumer and run', async () => {
    const warnings: string[] = [];
    const rowOf = (outboxId: string, consumer: string): DueDeliveryRow => ({
      ...{ createdAt: AT, outboxId, consumer, businessId: '1', attempts: 0, stuckSince: AT, nextAttemptAt: null },
    });
    const rows = [rowOf('1', 'gone'), rowOf('2', 'gone'), rowOf('3', 'left')];
    const source = new OutboxReconcileSource(
      { dueDeliveries: () => Promise.resolve(rows) } as unknown as OutboxDueScanPort,
      {} as OutboxPorts,
      {
        get: () => {
          throw new Error('unknown');
        },
      } as unknown as OutboxConsumerRegistry,
      {
        logger: { error: () => undefined, warn: (message) => warnings.push(message) },
        clock: { now: () => AT.getTime() },
      },
    );

    const found = [await source.findDue(AT, 50), await source.findDue(AT, 50, jobOf('3', 'left'))];
    const inOneRun = warnings.length;
    await source.findDue(AT, 50);

    expect(found).toEqual([[], []]);
    expect(inOneRun).toBe(2);
    expect(warnings).toHaveLength(4);
  });
});
