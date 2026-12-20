import type { WorkingHours, WorkingRange } from '@cod/shared';
import { DISTRIBUTION_DEFAULTS } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { cutoffBefore } from '../../domain/working-hours';

const DAYS = [0, 1, 2, 3, 4, 5, 6];

/** A week with the given ranges on the listed days (0 = Sunday) and none on the others. */
const weekOf = (timeZone: string, byDay: Partial<Record<number, WorkingRange[]>>): WorkingHours => ({
  timeZone,
  week: DAYS.map((day) => ({ day, ranges: byDay[day] ?? [] })),
});

const everyDay = (ranges: WorkingRange[]) => Object.fromEntries(DAYS.map((day) => [day, ranges]));

// Algiers is UTC+1 all year; the defaults are Saturday–Thursday 09:00–18:00, Friday closed.
const ALGIERS = DISTRIBUTION_DEFAULTS.workingHours;
const at = (iso: string) => new Date(iso);

describe('cutoffBefore', () => {
  it('goes 60 minutes back from Sunday 10:30 Algiers with 09:00–18:00 to Sunday 09:30', () => {
    // Act (2026-12-20 is a Sunday; 10:30 Algiers is 09:30 UTC)
    const cutoff = cutoffBefore(at('2026-12-20T09:30:00Z'), 60, ALGIERS);

    // Assert
    expect(cutoff).toEqual(at('2026-12-20T08:30:00Z'));
  });

  it('goes 30 minutes back from Sunday 09:10 to Saturday 17:40', () => {
    // Act
    const cutoff = cutoffBefore(at('2026-12-20T08:10:00Z'), 30, ALGIERS);

    // Assert
    expect(cutoff).toEqual(at('2026-12-19T16:40:00Z'));
  });

  it('counts an instant outside hours from the last range end', () => {
    // Act (Sunday 20:00 Algiers)
    const cutoff = cutoffBefore(at('2026-12-20T19:00:00Z'), 60, ALGIERS);

    // Assert (Sunday 17:00 Algiers)
    expect(cutoff).toEqual(at('2026-12-20T16:00:00Z'));
  });

  it('skips a closed Friday', () => {
    // Act (Saturday 09:30 Algiers: 30 minutes on Saturday, Friday closed, then Thursday)
    const cutoff = cutoffBefore(at('2026-12-19T08:30:00Z'), 60, ALGIERS);

    // Assert (Thursday 17:30 Algiers)
    expect(cutoff).toEqual(at('2026-12-17T16:30:00Z'));
  });

  it('counts a night shift 22:00–24:00 + 00:00–02:00 across midnight without a gap', () => {
    // Arrange
    const nights = weekOf(
      'Africa/Algiers',
      everyDay([
        { start: '00:00', end: '02:00' },
        { start: '22:00', end: '24:00' },
      ]),
    );

    // Act (Monday 01:00 Algiers, 120 minutes back)
    const cutoff = cutoffBefore(at('2026-12-21T00:00:00Z'), 120, nights);

    // Assert (Sunday 23:00 Algiers)
    expect(cutoff).toEqual(at('2026-12-20T22:00:00Z'));
  });

  it('returns null for an all-closed week', () => {
    // Act
    const cutoff = cutoffBefore(at('2026-12-20T09:30:00Z'), 30, weekOf('Africa/Algiers', {}));

    // Assert
    expect(cutoff).toBeNull();
  });

  it('returns null when the minutes reach back beyond 14 days', () => {
    // Arrange (30 minutes on Mondays only: at most three Mondays fall in 14 days)
    const mondays = weekOf('Africa/Algiers', { 1: [{ start: '09:00', end: '09:30' }] });

    // Act
    const cutoff = cutoffBefore(at('2026-12-20T09:30:00Z'), 120, mondays);

    // Assert
    expect(cutoff).toBeNull();
  });

  it('counts the shortened DST day of Europe/Paris (last Sunday of March) in real minutes', () => {
    // Arrange (Sundays 01:00–04:00; on 2026-03-29 clocks jump 02:00→03:00, so that range lasts 2 hours)
    const sundays = weekOf('Europe/Paris', { 0: [{ start: '01:00', end: '04:00' }] });

    // Act (Sunday 29 March 05:00 CEST, 150 minutes back: 120 that day, 30 the Sunday before)
    const cutoff = cutoffBefore(at('2026-03-29T03:00:00Z'), 150, sundays);

    // Assert (Sunday 22 March 03:30 CET)
    expect(cutoff).toEqual(at('2026-03-22T02:30:00Z'));
  });

  it('starts a range whose start falls in the DST gap at the gap end', () => {
    // Arrange (02:30 does not exist on 2026-03-29 in Paris; the range runs from 03:00 CEST = 01:00 UTC)
    const sundays = weekOf('Europe/Paris', { 0: [{ start: '02:30', end: '04:00' }] });

    // Act (Sunday 29 March 05:00 CEST, 60 minutes back fills that range exactly)
    const cutoff = cutoffBefore(at('2026-03-29T03:00:00Z'), 60, sundays);

    // Assert
    expect(cutoff).toEqual(at('2026-03-29T01:00:00Z'));
  });
});
