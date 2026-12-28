import { describe, expect, it } from 'vitest';
import { correctParcelEndBodySchema, lostParcelBodySchema, parcelStatusBodySchema } from '../../src';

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

  it.each([
    ['on its way', { to: 'on_the_way' }],
    ['delivered, with a reason', { to: 'delivered', reason }],
    ['back, with the returns to undo', { to: 'returned', reverseReturnIds: ['4', '5'] }],
    ['lost, with its reason and day', { to: 'lost', reason, lostAt: '2026-12-27' }],
  ])('takes a correction to %s', (_case, body) => {
    expect(correctParcelEndBodySchema.parse({ endId: '3', ...body })).toEqual({ endId: '3', ...body });
  });

  it.each([
    ['no end', { to: 'delivered', endId: undefined }],
    ['a stage that is no end', { to: 'in-transit' }],
    ['a loss without its reason', { to: 'lost', lostAt: '2026-12-27' }],
    ['a loss without its day', { to: 'lost', reason }],
    ['a day for anything but a loss', { to: 'returned', lostAt: '2026-12-27' }],
    ['a blank reason', { to: 'delivered', reason: ' ' }],
    ['one return named twice', { to: 'delivered', reverseReturnIds: ['4', '4'] }],
    ['an empty list of returns', { to: 'delivered', reverseReturnIds: [] }],
  ])('refuses a correction with %s', (_case, body) => {
    expect(correctParcelEndBodySchema.safeParse({ endId: '3', ...body }).success).toBe(false);
  });
});
