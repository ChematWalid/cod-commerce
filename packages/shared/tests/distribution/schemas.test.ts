import { describe, expect, it } from 'vitest';
import {
  assignmentEventPayloadSchema,
  assignmentFlaggedPayloadSchema,
  assignmentRuleDraftSchema,
  assignmentSettingsSchema,
  assignRequestSchema,
  DISTRIBUTION_DEFAULTS,
  DISTRIBUTION_LIMITS,
  isOutboxTopic,
  OPEN_ORDER_STATES,
  ORDER_CHANNELS,
  RECLAIMABLE_STATE,
  weeklyWorkingMinutes,
  workingHoursSchema,
  type AssignmentSettings,
} from '../../src';

const ID = '7000000000000001';
const OTHER_ID = '7000000000000002';

/** A valid settings body to break one field at a time. */
const settings = (patch: Partial<AssignmentSettings> = {}): unknown => ({ ...DISTRIBUTION_DEFAULTS, ...patch });

const hours = (ranges: readonly { start: string; end: string }[], timeZone = 'Africa/Algiers'): unknown => ({
  timeZone,
  week: Array.from({ length: 7 }, (_, day) => ({ day, ranges: day === 1 ? ranges : [] })),
});

describe('distribution defaults', () => {
  it('give mode nobody, Africa/Algiers, reclaim off, maxHops 3, Saturday to Thursday 09:00-18:00', () => {
    // Act
    const { mode, reclaimMinutes, maxHops, workingHours } = DISTRIBUTION_DEFAULTS;
    const openDays = workingHours.week.filter((entry) => entry.ranges.length > 0).map((entry) => entry.day);

    // Assert
    expect(mode).toBe('nobody');
    expect(reclaimMinutes).toBeNull();
    expect(maxHops).toBe(3);
    expect(workingHours.timeZone).toBe('Africa/Algiers');
    expect(openDays).toEqual([0, 1, 2, 3, 4, 6]);
    expect(workingHours.week[1]?.ranges).toEqual([{ start: '09:00', end: '18:00' }]);
  });
});

describe('working hours', () => {
  it('refuse a range whose end is before its start', () => {
    expect(workingHoursSchema.safeParse(hours([{ start: '18:00', end: '09:00' }])).success).toBe(false);
  });

  it('refuse overlapping ranges on one day', () => {
    expect(
      workingHoursSchema.safeParse(
        hours([
          { start: '08:00', end: '12:00' },
          { start: '11:00', end: '14:00' },
        ]),
      ).success,
    ).toBe(false);
  });

  it('accept an end of 24:00 so a night shift is two ranges', () => {
    expect(workingHoursSchema.safeParse(hours([{ start: '22:00', end: '24:00' }])).success).toBe(true);
  });

  it('refuse a start of 24:00 and a minute above 59', () => {
    expect(workingHoursSchema.safeParse(hours([{ start: '24:00', end: '24:00' }])).success).toBe(false);
    expect(workingHoursSchema.safeParse(hours([{ start: '09:60', end: '18:00' }])).success).toBe(false);
  });

  it('refuse an unknown time zone', () => {
    expect(workingHoursSchema.safeParse(hours([], 'Mars/Olympus')).success).toBe(false);
  });

  it('refuse more ranges a day than the limit', () => {
    const ranges = Array.from({ length: DISTRIBUTION_LIMITS.rangesPerDay + 1 }, (_, i) => ({
      start: `${String(i * 2).padStart(2, '0')}:00`,
      end: `${String(i * 2 + 1).padStart(2, '0')}:00`,
    }));
    expect(workingHoursSchema.safeParse(hours(ranges)).success).toBe(false);
  });

  it('count the working minutes of a week', () => {
    expect(weeklyWorkingMinutes(DISTRIBUTION_DEFAULTS.workingHours)).toBe(6 * 9 * 60);
  });
});

describe('assignment settings', () => {
  it('refuse reclaimMinutes above the minutes the week works', () => {
    // Arrange: one 60-minute range a week
    const body = settings({ reclaimMinutes: 61, workingHours: hours([{ start: '09:00', end: '10:00' }]) as never });

    // Act
    const result = assignmentSettingsSchema.safeParse(body);

    // Assert
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('reclaim-exceeds-week');
  });

  it('refuse reclaimMinutes 4 and 1441', () => {
    expect(assignmentSettingsSchema.safeParse(settings({ reclaimMinutes: 4 })).success).toBe(false);
    expect(assignmentSettingsSchema.safeParse(settings({ reclaimMinutes: 1441 })).success).toBe(false);
  });

  it('accept reclaim off and an in-range reclaim', () => {
    expect(assignmentSettingsSchema.safeParse(settings({ reclaimMinutes: null })).success).toBe(true);
    expect(assignmentSettingsSchema.safeParse(settings({ reclaimMinutes: 30, mode: 'evenly' })).success).toBe(true);
  });

  it('refuse a turn pointer: only the pick writes it', () => {
    expect(assignmentSettingsSchema.safeParse({ ...(settings() as object), turnPointer: ID }).success).toBe(false);
  });
});

describe('open order states', () => {
  it('are Pending and Scheduled, and only Pending is reclaimed', () => {
    expect(OPEN_ORDER_STATES).toEqual(['Pending', 'Scheduled']);
    expect(RECLAIMABLE_STATE).toBe('Pending');
  });
});

describe('assignment rule draft', () => {
  const draft = { name: 'Algiers', enabled: true, conditions: { wilayaCodes: ['16'] }, targetIds: [ID] };

  it('accepts a rule with one condition', () => {
    expect(assignmentRuleDraftSchema.safeParse(draft).success).toBe(true);
  });

  it('refuses a rule with no condition', () => {
    expect(assignmentRuleDraftSchema.safeParse({ ...draft, conditions: {} }).success).toBe(false);
  });

  it('refuses a rule with 21 targets', () => {
    const targetIds = Array.from({ length: 21 }, (_, i) => String(7000000000000100 + i));
    expect(assignmentRuleDraftSchema.safeParse({ ...draft, targetIds }).success).toBe(false);
  });

  it('refuses a rule with no target and an unknown wilaya', () => {
    expect(assignmentRuleDraftSchema.safeParse({ ...draft, targetIds: [] }).success).toBe(false);
    expect(assignmentRuleDraftSchema.safeParse({ ...draft, conditions: { wilayaCodes: ['99'] } }).success).toBe(false);
  });
});

describe('assignment rule sources', () => {
  const draftFrom = (sources: string[]) => ({ name: 'Web', enabled: true, conditions: { sources }, targetIds: [ID] });

  it('accept every order channel at once', () => {
    expect(assignmentRuleDraftSchema.safeParse(draftFrom([...ORDER_CHANNELS])).success).toBe(true);
  });

  it('refuse a channel no order can come from, which would never match', () => {
    expect(assignmentRuleDraftSchema.safeParse(draftFrom(['storefront', 'tiktok'])).success).toBe(false);
  });
});

describe('assign request', () => {
  it('refuses 101 ids and duplicate ids', () => {
    const many = Array.from({ length: 101 }, (_, i) => String(7000000000000100 + i));
    expect(assignRequestSchema.safeParse({ orderIds: many, assigneeId: ID }).success).toBe(false);
    expect(assignRequestSchema.safeParse({ orderIds: [ID, ID], assigneeId: ID }).success).toBe(false);
  });

  it('accepts a null assignee to unassign', () => {
    expect(assignRequestSchema.safeParse({ orderIds: [ID], assigneeId: null }).success).toBe(true);
  });
});

describe('payloads', () => {
  it('the flagged payload rejects extra keys', () => {
    const body = { codOrderId: ID, storeId: OTHER_ID, hops: 3 };
    expect(assignmentFlaggedPayloadSchema.safeParse(body).success).toBe(true);
    expect(assignmentFlaggedPayloadSchema.safeParse({ ...body, name: 'x' }).success).toBe(false);
  });

  it('the assignment event payload rejects a missing ruleId', () => {
    const body = { fromAssigneeId: null, toAssigneeId: ID, how: 'auto', reason: 'evenly', hop: null };
    expect(assignmentEventPayloadSchema.safeParse(body).success).toBe(false);
    expect(assignmentEventPayloadSchema.safeParse({ ...body, ruleId: null }).success).toBe(true);
  });

  it('order.assignment_flagged is an outbox topic', () => {
    expect(isOutboxTopic('order.assignment_flagged')).toBe(true);
  });
});
