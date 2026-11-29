import { RATE_LIMIT_POLICIES } from '@cod/plugin-rate-limit';
import { describe, expect, it } from 'vitest';
import {
  VISITOR_SESSION_PURGE_BUDGET_MS,
  VISITOR_SESSION_PURGE_INTERVAL_MINUTES,
  VISITOR_SESSION_PURGE_SCHEDULE,
  VISITOR_SESSION_PURGE_TIMEOUT_MS,
} from '../../domain/visitor-constants';
import {
  visitorSessionInflowCeilingPerDay,
  visitorSessionPurgeCapacityPerDay,
  visitorSessionPurgeRunsPerDay,
} from '../../domain/visitor-session-retention';

const MS_PER_MINUTE = 60_000;

describe('the visitor session retention throughput (#355)', () => {
  it('deletes at least as many sessions a day as the platform cap lets the flush create', () => {
    // Arrange
    const platformCap = RATE_LIMIT_POLICIES['storefront-visitor-platform'];
    const perMinute = (platformCap.capacity * 60) / platformCap.windowSeconds;

    // Act
    const capacity = visitorSessionPurgeCapacityPerDay();
    const inflow = visitorSessionInflowCeilingPerDay(perMinute);

    // Assert
    expect(capacity).toBeGreaterThanOrEqual(inflow);
  });

  it('caps the inflow at what the flush drains, whatever the platform cap', () => {
    // Act / Assert
    expect(visitorSessionInflowCeilingPerDay(Number.MAX_SAFE_INTEGER)).toBe(40_000 * 1440);
  });

  it('runs on its interval, each run finishing its budget before the next one starts', () => {
    // Assert
    expect(VISITOR_SESSION_PURGE_SCHEDULE).toBe('*/10 * * * *');
    expect(visitorSessionPurgeRunsPerDay()).toBe(144);
    expect(VISITOR_SESSION_PURGE_BUDGET_MS).toBeLessThan(VISITOR_SESSION_PURGE_TIMEOUT_MS);
    expect(VISITOR_SESSION_PURGE_TIMEOUT_MS).toBeLessThan(VISITOR_SESSION_PURGE_INTERVAL_MINUTES * MS_PER_MINUTE);
  });
});
