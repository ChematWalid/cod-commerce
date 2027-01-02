import type { DueJob } from '@cod/plugin-platform-jobs';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import type { BusinessId } from '@cod/shared';
import type { RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { DispatchReconcileSource } from '../../infrastructure/dispatch.reconcile-source';
import type { StaleParcel, StaleParcelQuery } from '../../infrastructure/dispatch.scan';

const NOW = new Date('2026-12-22T10:00:00.000Z');
const minutesAgo = (minutes: number): Date => new Date(NOW.getTime() - minutes * 60_000);
const row = (id: string, more: Partial<StaleParcel> = {}): StaleParcel => ({
  id,
  businessId: '1',
  attempts: 2,
  accepted: false,
  stateAt: minutesAgo(10),
  nextAttemptAt: null,
  ...more,
});

function sourceOf(rows: readonly StaleParcel[]) {
  const asked: StaleParcelQuery[] = [];
  const postpone = vi.fn(() => Promise.resolve());
  const exhaust = vi.fn((_scope: unknown, id: string) =>
    id === 'bad' ? Promise.reject(new Error('locked')) : Promise.resolve(id !== 'over'),
  );
  const of = (businessId: BusinessId) =>
    Promise.resolve(new RequestTenantScope({} as unknown as RequestContext, businessId));
  const stale = (query: StaleParcelQuery) => (asked.push(query), Promise.resolve([...rows]));
  return {
    source: new DispatchReconcileSource({ stale }, { of }, { postpone }, { exhaust }),
    asked,
    postpone,
    exhaust,
  };
}

describe('DispatchReconcileSource (B2)', () => {
  it("offers each stale parcel's own job, and pages after the last one", async () => {
    // Arrange
    const { source, asked } = sourceOf([row('7', { nextAttemptAt: minutesAgo(2) })]);

    // Act
    const [first] = await source.findDue(NOW, 50);
    await source.findDue(NOW, 50, first);

    // Assert
    expect(first).toEqual({
      queue: 'dispatch',
      data: { jobId: 'dsp-7', parcelId: '7', businessId: '1' },
      attempts: 2,
      stuckSince: minutesAgo(10),
      nextAttemptAt: minutesAgo(2),
    });
    expect(asked).toEqual([
      { before: minutesAgo(1), limit: 50, after: undefined },
      { before: minutesAgo(1), limit: 50, after: { stateAt: minutesAgo(10), id: '7' } },
    ]);
  });

  it('never counts the calls of a parcel the carrier accepted, so it is never given up on', async () => {
    // Act
    const [due] = await sourceOf([row('7', { attempts: 5, accepted: true })]).source.findDue(NOW, 50);

    // Assert
    expect(due?.attempts).toBe(0);
  });

  it('leaves a queued job five minutes, unless a job moved the parcel meanwhile', async () => {
    // Arrange
    const { source, postpone } = sourceOf([row('7')]);

    // Act
    await source.markEnqueued(await source.findDue(NOW, 50), NOW);

    // Assert
    expect(postpone).toHaveBeenCalledWith(expect.anything(), '7', { from: null, to: minutesAgo(-5) });
  });

  it('tells whether it ended an exhausted parcel, and throws when it could not', async () => {
    // Arrange
    const { source } = sourceOf([]);
    const jobOf = (parcelId: string): DueJob => ({
      queue: 'dispatch',
      data: { jobId: `dsp-${parcelId}`, parcelId, businessId: '1' },
      attempts: 5,
      stuckSince: NOW,
    });

    // Act
    const ended = [await source.markExhausted(jobOf('1')), await source.markExhausted(jobOf('over'))];

    // Assert
    expect(ended).toEqual([true, false]);
    await expect(source.markExhausted(jobOf('bad'))).rejects.toThrow('locked');
  });
});
