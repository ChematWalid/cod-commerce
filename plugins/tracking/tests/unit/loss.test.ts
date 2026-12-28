import { describe, expect, it } from 'vitest';
import { lostAtOf } from '../../domain/loss';

const NOW = new Date('2026-12-28T23:30:00Z');

describe('when a parcel was lost', () => {
  it('is the end of the day the member names, in the business time zone', () => {
    expect(lostAtOf('2026-12-27', NOW)).toEqual(new Date('2026-12-27T22:59:59.999Z'));
  });

  it('is now for today, which has begun in Algiers before it does in UTC', () => {
    expect(lostAtOf('2026-12-29', NOW)).toEqual(NOW);
  });

  it('is refused for a day to come', () => {
    expect(lostAtOf('2026-12-30', NOW)).toBeNull();
  });
});
