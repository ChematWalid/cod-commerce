import { QUEUES, type TenantScope } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { OutboxEnvironment, OutboxPorts, OutboxStorePort, RemovedConsumerQuery } from '../../application/ports';
import { RemovedConsumers } from '../../application/removed-consumers';
import { OUTBOX_SWEEP_BATCH_SIZE, REMOVED_CONSUMER_BUDGET_MS, REMOVED_CONSUMER_QUIET_MS } from '../../domain/constants';

const NOW = new Date('2027-01-02T10:00:00.000Z');
const DAY_MS = 86_400_000;
const TWO_DAYS_AGO = new Date('2026-12-31T10:00:00.000Z');
type Finish = OutboxStorePort['finishDelivery'];

function removedOver(rows: number, finish: Finish = () => Promise.resolve(true), names = ['capi']) {
  const open = Array.from({ length: rows }, (_, index) => ({
    ...{
      createdAt: TWO_DAYS_AGO,
      outboxId: String(index + 1),
      consumer: 'gone',
      businessId: index % 2 === 0 ? '1' : '2',
    },
  }));
  const asked: RemovedConsumerQuery[] = [];
  const ends: string[] = [];
  const counted: string[] = [];
  const logs: Record<string, unknown>[] = [];
  const clock = { at: 0 };
  const registry = { finalNames: () => names };
  const scan = {
    removedConsumerDeliveries: (query: RemovedConsumerQuery) => {
      asked.push(query);
      const from = Number(query.after?.outboxId ?? 0);
      return Promise.resolve(open.slice(from, from + query.limit));
    },
  };
  const finishDelivery: Finish = (scope, key, outcome, at) => {
    ends.push(`${scope.businessId}:${key.outboxId}`);
    return finish(scope, key, outcome, at);
  };
  const ports = {
    scopes: {
      plain: <T>(businessId: string, work: (scope: TenantScope) => Promise<T>) => work({ businessId } as never),
    },
    store: { finishDelivery },
  } as unknown as OutboxPorts;
  const environment = {
    logger: { error: (message: string) => logs.push(JSON.parse(message) as never), warn: () => undefined },
    clock: { now: () => clock.at },
    meter: { delivered: (consumer: string, result: string) => counted.push(`${consumer}:${result}`) },
  } as unknown as OutboxEnvironment;
  return { removed: new RemovedConsumers(scan, ports, registry, environment), asked, ends, counted, logs, clock };
}

describe('the events of a consumer that no longer exists', () => {
  it('end as failed in their own business, counted as unknown and named in the log', async () => {
    // Arrange
    const outcomes: unknown[] = [];
    const world = removedOver(2, (_scope, _key, outcome, at) => {
      outcomes.push([outcome, at]);
      return Promise.resolve(true);
    });

    // Act
    const result = await world.removed.end(NOW);

    // Assert
    expect(result).toEqual({ ended: 2 });
    expect(world.asked).toMatchObject([{ known: ['capi'], untouchedSince: TWO_DAYS_AGO }]);
    expect(world.ends).toEqual(['1:1', '2:2']);
    expect(outcomes[0]).toEqual([
      { status: 'failed', lastError: 'consumer unknown', untouchedSince: TWO_DAYS_AGO },
      NOW,
    ]);
    expect(world.counted).toEqual(['unknown:failed', 'unknown:failed']);
    expect(world.logs[0]).toEqual({
      ...{ event: 'outbox.delivery.consumer_unknown', businessId: '1', outboxId: '1', consumer: 'gone' },
    });
  });

  it('are not counted when a server took or ended them meanwhile', async () => {
    // Arrange
    const { removed, counted, logs } = removedOver(1, () => Promise.resolve(false));

    // Act
    const result = await removed.end(NOW);

    // Assert
    expect(result).toEqual({ ended: 0 });
    expect([counted, logs]).toEqual([[], []]);
  });

  it('go on past one that cannot be ended, over every page', async () => {
    // Arrange
    const world = removedOver(OUTBOX_SWEEP_BATCH_SIZE + 1, (_scope, { outboxId }) =>
      outboxId === '1' ? Promise.reject(new TypeError('secret=hunter2')) : Promise.resolve(true),
    );

    // Act
    const result = await world.removed.end(NOW);

    // Assert
    expect(result).toEqual({ ended: OUTBOX_SWEEP_BATCH_SIZE });
    expect(world.counted).toHaveLength(OUTBOX_SWEEP_BATCH_SIZE);
    expect(world.logs[0]).toMatchObject({
      event: 'outbox.delivery.end_failed',
      outboxId: '1',
      errorClass: 'TypeError',
    });
    expect(JSON.stringify(world.logs)).not.toContain('hunter2');
  });

  it('stop when the time of the run is used up', async () => {
    // Arrange
    const world = removedOver(3, () => {
      world.clock.at += REMOVED_CONSUMER_BUDGET_MS / 2;
      return Promise.resolve(true);
    });

    // Act
    const result = await world.removed.end(NOW);

    // Assert
    expect(result).toEqual({ ended: 2 });
  });

  it('are left alone while this server knows no consumer at all', async () => {
    // Arrange
    const { removed, asked } = removedOver(1, undefined, []);

    // Act
    const result = await removed.end(NOW);

    // Assert
    expect(result).toEqual({ ended: 0 });
    expect(asked).toEqual([]);
  });

  it.each(Object.entries(QUEUES))(
    'wait at least a day longer than all the waits between the tries of %s together',
    (_name, spec) => {
      // Act
      const waits = Array.from({ length: spec.attempts - 1 }, (_, index) =>
        spec.backoff.type === 'fixed' ? spec.backoff.delayMs : spec.backoff.delayMs * 2 ** index,
      );

      // Assert
      expect(REMOVED_CONSUMER_QUIET_MS - waits.reduce((sum, wait) => sum + wait, 0)).toBeGreaterThanOrEqual(DAY_MS);
    },
  );
});
