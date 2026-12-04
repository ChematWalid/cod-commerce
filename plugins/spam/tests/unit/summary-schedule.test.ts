import { SPAM_SETTINGS_DEFAULTS, type SpamSettingsInput } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { dueSummaryDay, localDayTime, type SummaryState } from '../../domain/summary-schedule';

const ALGIERS: SpamSettingsInput = {
  ...SPAM_SETTINGS_DEFAULTS,
  summaryEnabled: true,
  summaryTime: '20:00',
  timezone: 'Africa/Algiers',
};
const stateOf = (settings: Partial<SpamSettingsInput>, lastSummaryOn: string | null = null): SummaryState => ({
  settings: { ...ALGIERS, ...settings },
  lastSummaryOn,
});

describe('the store-local clock', () => {
  it('reads the local day and time in the zone, past a UTC midnight', () => {
    // Arrange
    const now = new Date('2026-12-04T23:30:00.000Z');

    // Act
    const algiers = localDayTime(now, 'Africa/Algiers');
    const auckland = localDayTime(now, 'Pacific/Auckland');

    // Assert
    expect(algiers).toEqual({ day: '2026-12-05', time: '00:30' });
    expect(auckland).toEqual({ day: '2026-12-05', time: '12:30' });
  });
});

describe('the daily summary schedule (D4505)', () => {
  it('is not due before the store-local summary time, and is due from it', () => {
    // Arrange
    const before = new Date('2026-12-04T18:59:00.000Z');
    const at = new Date('2026-12-04T19:00:00.000Z');

    // Act / Assert
    expect(dueSummaryDay(stateOf({}), before)).toBeNull();
    expect(dueSummaryDay(stateOf({}), at)).toBe('2026-12-04');
  });

  it('follows the store zone, not UTC', () => {
    // Arrange
    const now = new Date('2026-12-04T19:30:00.000Z');

    // Act / Assert
    expect(dueSummaryDay(stateOf({ timezone: 'Africa/Algiers' }), now)).toBe('2026-12-04');
    expect(dueSummaryDay(stateOf({ timezone: 'America/New_York' }), now)).toBeNull();
  });

  it('is due once per local day', () => {
    // Arrange
    const now = new Date('2026-12-04T21:00:00.000Z');

    // Act / Assert
    expect(dueSummaryDay(stateOf({}, '2026-12-04'), now)).toBeNull();
    expect(dueSummaryDay(stateOf({}, '2026-12-03'), now)).toBe('2026-12-04');
  });

  it('sends only today for a store whose earlier days were missed', () => {
    // Act
    const day = dueSummaryDay(stateOf({}, '2026-11-20'), new Date('2026-12-04T21:00:00.000Z'));

    // Assert
    expect(day).toBe('2026-12-04');
  });

  it('is never due while the toggle is off', () => {
    // Act
    const day = dueSummaryDay(stateOf({ summaryEnabled: false }), new Date('2026-12-04T21:00:00.000Z'));

    // Assert
    expect(day).toBeNull();
  });
});
