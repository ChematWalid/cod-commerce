import { describe, expect, it } from 'vitest';
import { lostParcelBodySchema, parcelStatusBodySchema } from '../../src';

const reason = 'The carrier says it was stolen';

describe('what a member may send about a parcel', () => {
  it.each(['delivered', 'returned', 'lost'])('refuses the end %s as an ordinary status', (trackingStatus) => {
    expect(parcelStatusBodySchema.safeParse({ trackingStatus }).success).toBe(false);
  });

  it('takes a loss with a reason and a day', () => {
    expect(lostParcelBodySchema.parse({ reason: `  ${reason} `, lostAt: '2026-12-27' })).toEqual({
      reason,
      lostAt: '2026-12-27',
    });
  });

  it.each([
    ['no reason', { lostAt: '2026-12-27' }],
    ['a blank reason', { reason: '   ', lostAt: '2026-12-27' }],
    ['a reason of 501 characters', { reason: 'a'.repeat(501), lostAt: '2026-12-27' }],
    ['no day', { reason }],
    ['a day that does not exist', { reason, lostAt: '2026-02-30' }],
    ['anything more', { reason, lostAt: '2026-12-27', endId: '1' }],
  ])('refuses a loss with %s', (_case, body) => {
    expect(lostParcelBodySchema.safeParse(body).success).toBe(false);
  });
});
