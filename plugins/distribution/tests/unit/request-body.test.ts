import { assignmentSettingsUpdateSchema, DISTRIBUTION_DEFAULTS } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { parseBody } from '../../api/request-body';
import { DISTRIBUTION_ERROR_CODES as C } from '../../domain/constants';

const ONE_HOUR_WEEK = {
  ...DISTRIBUTION_DEFAULTS.workingHours,
  week: DISTRIBUTION_DEFAULTS.workingHours.week.map(({ day }) => ({
    day,
    ranges: day === 0 ? [{ start: '09:00', end: '10:00' }] : [],
  })),
};

describe('parseBody', () => {
  it('answers reclaim-exceeds-week for a reclaim time beyond the week of working minutes', () => {
    // Arrange
    const body = { ...DISTRIBUTION_DEFAULTS, reclaimMinutes: 61, workingHours: ONE_HOUR_WEEK };

    // Act and assert
    expect(() => parseBody(assignmentSettingsUpdateSchema, body)).toThrow(
      expect.objectContaining({ code: C.RECLAIM_EXCEEDS_WEEK }),
    );
  });

  it('answers invalid-input for any other refusal, and the parsed body otherwise', () => {
    // Act and assert
    expect(() => parseBody(assignmentSettingsUpdateSchema, { mode: 'everyone' })).toThrow(
      expect.objectContaining({ code: C.INVALID_INPUT }),
    );
    expect(parseBody(assignmentSettingsUpdateSchema, { ...DISTRIBUTION_DEFAULTS, reclaimMinutes: 60 })).toMatchObject({
      reclaimMinutes: 60,
    });
  });
});
