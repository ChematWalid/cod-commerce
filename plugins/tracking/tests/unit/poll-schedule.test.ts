import { TERMINAL_TRACKING_STATUSES, TRACKING_STATUSES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { backoffOf, nextCheckOf, pauseOf, questionsOf } from '../../domain/poll-schedule';

const NOW = new Date('2026-12-24T10:00:00.000Z');
const secondsTo = (at: Date | null): number | null => (at === null ? null : (at.getTime() - NOW.getTime()) / 1000);

describe('when a parcel is checked again', () => {
  it('has an interval for every stage but the finished ones', () => {
    const unplanned = TRACKING_STATUSES.filter((status) => nextCheckOf(status, NOW, 0) === null);

    expect(unplanned).toEqual(TERMINAL_TRACKING_STATUSES);
  });

  it('looks most often at a parcel out for delivery', () => {
    expect(secondsTo(nextCheckOf('out-for-delivery', NOW, 0))).toBe(1800);
    expect(secondsTo(nextCheckOf('in-transit', NOW, 0))).toBe(7200);
  });

  it('waits twice as long after each check in vain, up to a limit', () => {
    const waits = [1, 2, 3, 40].map((failed) => secondsTo(backoffOf(failed, NOW, 0)));

    expect(waits).toEqual([600, 1200, 2400, 21600]);
  });

  it('spreads checks over a tenth of their delay', () => {
    expect(secondsTo(pauseOf(100, NOW, 1))).toBe(110);
  });

  it('asks about parcels that failed last, and by fewer and fewer', () => {
    const parcels = [2, 0, 1, 2, 0].map((failedChecks) => ({ failedChecks }));

    const sizes = questionsOf(parcels, 100).map((question) => question.map(({ failedChecks }) => failedChecks));

    expect(sizes).toEqual([[0, 0], [1], [2], [2]]);
  });
});
