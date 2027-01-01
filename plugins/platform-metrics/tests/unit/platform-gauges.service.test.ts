import { describe, expect, it } from 'vitest';
import { PlatformGaugesService } from '../../application/platform-gauges.service';
import type { QueueSnapshot } from '../../domain/queue-gauges';
import { fakeSources, NOW, secondsAgo } from './fake-sources';

const valueOf = (
  readings: Awaited<ReturnType<PlatformGaugesService['read']>>,
  metric: string,
  attributes: Record<string, string> = {},
): number | undefined =>
  readings.find((r) => r.metric === metric && JSON.stringify(r.attributes) === JSON.stringify(attributes))?.value;

describe('PlatformGaugesService', () => {
  it('reports the outbox backlog through the outbox due scan', async () => {
    // Arrange
    const sources = fakeSources({
      outbox: {
        pendingSummary: () => Promise.resolve({ pending: 7, oldest: secondsAgo(125) }),
        deadSummary: () => Promise.resolve({ parked: 2, failed: 1 }),
      },
    });

    // Act
    const readings = await new PlatformGaugesService(sources).read();

    // Assert
    expect(valueOf(readings, 'outbox_pending')).toBe(7);
    expect(valueOf(readings, 'outbox_oldest_age_seconds')).toBe(125);
  });

  it('reports an empty outbox as zero pending and zero age', async () => {
    // Arrange
    const sources = fakeSources();

    // Act
    const readings = await new PlatformGaugesService(sources).read();

    // Assert
    expect(valueOf(readings, 'outbox_pending')).toBe(0);
    expect(valueOf(readings, 'outbox_oldest_age_seconds')).toBe(0);
  });

  it('reports each scheduled task that succeeded once and leaves out one that never did', async () => {
    // Arrange
    const sources = fakeSources({
      tasks: {
        lastSuccess: () => Promise.resolve(new Map([['outbox-sweeper', secondsAgo(61)]])),
        scheduledTaskIds: () => ['outbox-sweeper', 'job-reconciler'],
      },
    });

    // Act
    const readings = await new PlatformGaugesService(sources).read();

    // Assert
    const tasks = readings.filter((r) => r.metric === 'scheduler_task_last_success_age_seconds');
    expect(tasks).toEqual([
      { metric: 'scheduler_task_last_success_age_seconds', value: 61, attributes: { task: 'outbox-sweeper' } },
    ]);
  });

  it('groups queue jobs by pool and job name, with exact pool totals', async () => {
    // Arrange
    const critical: QueueSnapshot = {
      counts: { waiting: 950, active: 3, failed: 1, delayed: 0 },
      jobs: [
        { name: 'dispatch', state: 'waiting', enqueuedAtMs: NOW - 30_000 },
        { name: 'dispatch', state: 'waiting', enqueuedAtMs: NOW - 10_000 },
        { name: 'notifications', state: 'active', enqueuedAtMs: NOW - 2_000 },
      ],
    };
    const sources = fakeSources({
      queues: {
        snapshotOf: (pool) =>
          Promise.resolve(
            pool === 'critical' ? critical : { ...critical, counts: { ...critical.counts, waiting: 0 }, jobs: [] },
          ),
      },
    });

    // Act
    const readings = await new PlatformGaugesService(sources).read();

    // Assert
    expect(valueOf(readings, 'queue_pool_jobs', { pool: 'critical', state: 'waiting' })).toBe(950);
    expect(valueOf(readings, 'queue_pool_jobs', { pool: 'bulk', state: 'waiting' })).toBe(0);
    expect(valueOf(readings, 'queue_jobs', { pool: 'critical', queue: 'dispatch', state: 'waiting' })).toBe(2);
    expect(valueOf(readings, 'queue_jobs', { pool: 'critical', queue: 'notifications', state: 'active' })).toBe(1);
    expect(valueOf(readings, 'queue_oldest_waiting_age_seconds', { pool: 'critical', queue: 'dispatch' })).toBe(30);
  });

  it('keeps the other gauges and logs the source when one read fails', async () => {
    // Arrange
    const sources = fakeSources({
      outbox: {
        pendingSummary: () => Promise.reject(new Error('database down')),
        deadSummary: () => Promise.reject(new Error('database down')),
      },
      tasks: {
        lastSuccess: () => Promise.resolve(new Map([['outbox-sweeper', secondsAgo(5)]])),
        scheduledTaskIds: () => ['outbox-sweeper'],
      },
    });

    // Act
    const readings = await new PlatformGaugesService(sources).read();

    // Assert
    expect(valueOf(readings, 'outbox_pending')).toBeUndefined();
    expect(valueOf(readings, 'scheduler_task_last_success_age_seconds', { task: 'outbox-sweeper' })).toBe(5);
    expect(sources.errors).toEqual([
      expect.stringContaining('outbox backlog gauges'),
      expect.stringContaining('outbox dead deliveries gauges'),
    ]);
    expect(sources.errors[0]).toContain('database down');
  });

  it('reports the intake spool length its source reads (D3418)', async () => {
    // Arrange
    const sources = fakeSources({
      spool: { length: () => Promise.resolve(42), deadLetterLength: () => Promise.resolve(3) },
    });

    // Act
    const readings = await new PlatformGaugesService(sources).read();

    // Assert
    expect(valueOf(readings, 'intake_spool_length')).toBe(42);
    expect(valueOf(readings, 'intake_spool_dead_letter_length')).toBe(3);
  });

  it('leaves the intake spool gauge out when its source fails, and reports the others', async () => {
    // Arrange
    const closed = (): Promise<number> => Promise.reject(new Error('Connection is closed.'));
    const sources = fakeSources({ spool: { length: closed, deadLetterLength: closed } });

    // Act
    const readings = await new PlatformGaugesService(sources).read();

    // Assert
    expect(valueOf(readings, 'intake_spool_length')).toBeUndefined();
    expect(valueOf(readings, 'outbox_pending')).toBe(0);
    expect(sources.errors).toEqual([
      expect.stringContaining('intake spool gauges'),
      expect.stringContaining('intake spool dead-letter gauges'),
    ]);
  });

  it('keeps the spool length when only the dead-letter read fails', async () => {
    // Arrange
    const sources = fakeSources({
      spool: { length: () => Promise.resolve(5), deadLetterLength: () => Promise.reject(new Error('closed')) },
    });

    // Act
    const readings = await new PlatformGaugesService(sources).read();

    // Assert
    expect(valueOf(readings, 'intake_spool_length')).toBe(5);
    expect(valueOf(readings, 'intake_spool_dead_letter_length')).toBeUndefined();
  });
});

describe('the oldest dispatching parcel', () => {
  const METRIC = 'dispatch_oldest_dispatching_seconds';

  it.each([
    ['its age', secondsAgo(610), 610],
    ['zero when none is dispatching', null, 0],
  ])('reports %s', async (_name, oldest, expected) => {
    // Arrange
    const sources = fakeSources({
      dispatch: { ...fakeSources().dispatch, oldestDispatchingAt: () => Promise.resolve(oldest) },
    });

    // Act
    const readings = await new PlatformGaugesService(sources).read();

    // Assert
    expect(valueOf(readings, METRIC)).toBe(expected);
  });
});

describe('the oldest open parcel request', () => {
  it('reports its age', async () => {
    // Arrange
    const sources = fakeSources({
      dispatch: {
        ...fakeSources().dispatch,
        oldestOpenActionAt: () => Promise.resolve(secondsAgo(700)),
      },
    });

    // Act
    const readings = await new PlatformGaugesService(sources).read();

    // Assert
    expect(valueOf(readings, 'parcel_action_oldest_open_seconds')).toBe(700);
  });
});

describe('parcels in doubt', () => {
  it('reports how many there are, how old the oldest is, and those no order follows', async () => {
    // Arrange
    const sources = fakeSources({
      dispatch: {
        ...fakeSources().dispatch,
        parcelsInDoubt: () => Promise.resolve({ count: 2, oldestAt: secondsAgo(90_000) }),
        parcelsNotAdopted: () => Promise.resolve(1),
      },
    });

    // Act
    const readings = await new PlatformGaugesService(sources).read();

    // Assert
    expect(valueOf(readings, 'parcels_in_doubt')).toBe(2);
    expect(valueOf(readings, 'parcel_in_doubt_oldest_seconds')).toBe(90_000);
    expect(valueOf(readings, 'parcels_not_adopted')).toBe(1);
  });

  it('counts those of finished orders without giving them an age', async () => {
    const parcelsInDoubt = () => Promise.resolve({ count: 2, oldestAt: null });
    const sources = fakeSources({ dispatch: { ...fakeSources().dispatch, parcelsInDoubt } });

    const readings = await new PlatformGaugesService(sources).read();

    expect(valueOf(readings, 'parcels_in_doubt')).toBe(2);
    expect(valueOf(readings, 'parcel_in_doubt_oldest_seconds')).toBe(0);
  });
});

describe('parcels dispatching for longer than they may', () => {
  it('are counted apart: those the carrier accepted, and those it did not', async () => {
    const parcelsOverdue = () => Promise.resolve({ accepted: 2, notAccepted: 1 });
    const sources = fakeSources({ dispatch: { ...fakeSources().dispatch, parcelsOverdue } });

    const readings = await new PlatformGaugesService(sources).read();

    const overdue = readings.filter(({ metric }) => metric === 'parcels_dispatch_overdue');
    expect(overdue.map(({ value, attributes }) => [attributes, value])).toEqual([
      [{ accepted: 'true' }, 2],
      [{ accepted: 'false' }, 1],
    ]);
  });
});

describe('the inbound webhook gateway', () => {
  it.each([
    ['0 while it is on', true, 0],
    ['1 while it is switched off', false, 1],
  ])('reports its backlog and a kill switch of %s', async (_name, isOn, state) => {
    // Arrange
    const sources = fakeSources({
      webhooks: { backlog: () => Promise.resolve(12), isEnabled: () => Promise.resolve(isOn) },
    });

    // Act
    const readings = await new PlatformGaugesService(sources).read();

    // Assert
    expect(valueOf(readings, 'inbound_webhook_backlog')).toBe(12);
    expect(valueOf(readings, 'webhooks_kill_switch_state')).toBe(state);
  });

  it('does not report the switch as on when the flags cannot be read', async () => {
    // Arrange
    const sources = fakeSources({
      webhooks: { backlog: () => Promise.resolve(3), isEnabled: () => Promise.reject(new Error('flags down')) },
    });

    // Act
    const readings = await new PlatformGaugesService(sources).read();

    // Assert
    expect(valueOf(readings, 'inbound_webhook_backlog')).toBe(3);
    expect(valueOf(readings, 'webhooks_kill_switch_state')).toBeUndefined();
  });
});

describe('PlatformGaugesService, stock locations', () => {
  it('reports how many variants are below 0 at the resting location', async () => {
    const sources = fakeSources({ locations: { countShort: () => Promise.resolve(3) } });

    const readings = await new PlatformGaugesService(sources).read();

    expect(valueOf(readings, 'inventory_locations_short')).toBe(3);
  });
});
