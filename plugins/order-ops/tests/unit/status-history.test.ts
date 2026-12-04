import { describe, expect, it } from 'vitest';
import { statusHistoryOf } from '../../domain/status-history';

const at = (iso: string): Date => new Date(iso);
const MINUTE_MS = 60_000;

describe('statusHistoryOf', () => {
  it('starts in pending at the creation date and keeps the current stage open until now', () => {
    // Arrange: intake writes no status event (D4107)
    const createdAt = at('2026-12-01T10:00:00Z');

    // Act
    const history = statusHistoryOf(createdAt, [], at('2026-12-01T10:30:00Z'));

    // Assert
    expect(history).toEqual([{ date: createdAt, status: 'pending', duration: 30 * MINUTE_MS }]);
  });

  it('gives each stage the time until the next change, in API statuses', () => {
    // Arrange
    const createdAt = at('2026-12-01T10:00:00Z');
    const changes = [
      { at: at('2026-12-01T10:05:00Z'), to: 'Confirmed' },
      { at: at('2026-12-01T11:05:00Z'), to: 'Shipped' },
    ] as const;

    // Act
    const history = statusHistoryOf(createdAt, changes, at('2026-12-01T12:05:00Z'));

    // Assert
    expect(history).toEqual([
      { date: createdAt, status: 'pending', duration: 5 * MINUTE_MS },
      { date: changes[0].at, status: 'confirmed', duration: 60 * MINUTE_MS },
      { date: changes[1].at, status: 'dispatched', duration: 60 * MINUTE_MS },
    ]);
  });

  it('orders changes by date whatever order they are read in', () => {
    // Arrange
    const createdAt = at('2026-12-01T10:00:00Z');
    const cancel = { at: at('2026-12-01T10:10:00Z'), to: 'Cancelled' } as const;
    const restore = { at: at('2026-12-01T10:20:00Z'), to: 'Pending' } as const;

    // Act
    const history = statusHistoryOf(createdAt, [restore, cancel], at('2026-12-01T10:20:00Z'));

    // Assert
    expect(history.map((stage) => [stage.status, stage.duration])).toEqual([
      ['pending', 10 * MINUTE_MS],
      ['canceled', 10 * MINUTE_MS],
      ['pending', 0],
    ]);
  });

  it('never gives a stage a negative duration when now is behind the last change', () => {
    // Arrange: clocks of two hosts disagree by a few seconds
    const createdAt = at('2026-12-01T10:00:00Z');

    // Act
    const history = statusHistoryOf(createdAt, [], at('2026-12-01T09:59:58Z'));

    // Assert
    expect(history[0]?.duration).toBe(0);
  });
});
