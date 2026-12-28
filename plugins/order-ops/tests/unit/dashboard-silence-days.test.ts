import { CARRIER_SILENCE_DAYS } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { silenceDaysOf } from '../../dashboard/model/silence-days';

const { min, max } = CARRIER_SILENCE_DAYS;

describe('the days without news a member types', () => {
  it('are a whole number within the limits, and an empty box keeps the default', () => {
    expect([String(min), ` ${String(max)} `, ' '].map(silenceDaysOf)).toEqual([min, max, null]);
  });

  it.each([String(min - 1), String(max + 1), '2.5', '-3', 'x'])('are refused as "%s"', (text) => {
    expect(silenceDaysOf(text)).toBeUndefined();
  });
});
