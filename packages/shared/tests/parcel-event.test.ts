import { describe, expect, it } from 'vitest';
import { TRACKING_STATUSES, type TrackingStatus } from '../src/statuses/tracking-statuses';
import {
  judgeParcelEvent,
  LATE_AFTER_HOURS,
  PARCEL_ENDS,
  TERMINAL_TRACKING_STATUSES,
  TRACKING_VIEW_STATUSES,
} from '../src/tracking';

const NOW = new Date('2026-12-22T12:00:00Z');
const at = (hour: number): Date => new Date(Date.UTC(2026, 11, 22, hour));
const current = (status: TrackingStatus) => ({ status, lastEventAt: at(9) });
const judge = (from: TrackingStatus, status: TrackingStatus | null, hour: number) =>
  judgeParcelEvent(current(from), { status, occurredAt: at(hour) }, NOW);

describe('judgeParcelEvent', () => {
  it('applies a newer stage, backwards included', () => {
    expect(judge('out-for-delivery', 'in-desk', 10)).toEqual({ outcome: 'applied', status: 'in-desk', at: at(10) });
  });

  it('applies a new stage reported at the same minute', () => {
    expect(judge('to-desk', 'in-desk', 9).outcome).toBe('applied');
  });

  it('ignores an older update and a repeat of the current stage', () => {
    expect(judge('in-transit', 'in-desk', 8).outcome).toBe('stale');
    expect(judge('in-transit', 'in-transit', 10).outcome).toBe('unchanged');
  });

  it('never loses a late delivered or returned, and keeps the newer time', () => {
    expect(judge('in-transit', 'delivered', 8)).toEqual({ outcome: 'applied', status: 'delivered', at: at(9) });
    expect(judge('returning', 'returned', 8).outcome).toBe('applied');
  });

  it('changes nothing after a final stage', () => {
    expect(judge('delivered', 'returning', 11).outcome).toBe('after-terminal');
  });

  it('keeps the stage for a status we do not map', () => {
    expect(judge('in-transit', null, 11)).toEqual({ outcome: 'raw-only', status: 'in-transit', at: at(11) });
  });

  it('reads a time in the future as now, so it cannot block later updates', () => {
    expect(judge('in-desk', 'in-transit', 23).at).toEqual(NOW);
  });
});

describe('a lost parcel', () => {
  it('has ended, as a delivered or a returned one has', () => {
    expect(PARCEL_ENDS).toEqual(['delivered', 'returned', 'lost']);
    expect(judge('in-transit', 'lost', 11)).toEqual({ outcome: 'applied', status: 'lost', at: at(11) });
    expect(judge('lost', 'in-transit', 12).outcome).toBe('after-terminal');
  });
});

describe('tracking views and thresholds', () => {
  it('puts every unfinished stage in the active view and gives it a late threshold', () => {
    const unfinished = TRACKING_STATUSES.filter((status) => !TERMINAL_TRACKING_STATUSES.includes(status));

    expect(TRACKING_VIEW_STATUSES.active).toEqual(unfinished);
    expect(Object.keys(LATE_AFTER_HOURS)).toEqual(unfinished);
  });

  it('keeps the delivered and on-the-way views apart', () => {
    expect(TRACKING_VIEW_STATUSES.delivered).toEqual(['delivered']);
    expect(TRACKING_VIEW_STATUSES['on-the-way']).not.toContain('delivered');
    expect(TRACKING_VIEW_STATUSES.all).toBeNull();
  });
});
