import { TRACKING_ERROR_CODES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  contradictionOf,
  correctionBodyOf,
  correctionsOffered,
  needsReason,
} from '../../dashboard/model/end-correction';
import { goneSince } from '../../dashboard/model/parcel-view';

const END = { id: '6', end: 'delivered', correction: 'free', mayBeLost: true } as const;
const DRAFT = { to: 'on_the_way', reason: '', lostAt: '2026-12-28' } as const;
const RETURNS = [{ id: '9', kind: 'undelivered', restock: 2, damaged: 1, missing: 0 }] as const;

describe('the dialog that corrects how a parcel ended', () => {
  it('offers every other end, and a loss only to a member who may mark one', () => {
    expect(correctionsOffered(END)).toEqual(['on_the_way', 'returned', 'lost']);
    expect(correctionsOffered({ ...END, mayBeLost: false })).toEqual(['on_the_way', 'returned']);
  });

  it('asks for a reason against the carrier and for a loss, and sends nothing without it', () => {
    const against = { ...END, correction: 'with-reason' } as const;

    expect([needsReason(END, 'returned'), needsReason(END, 'lost'), needsReason(against, 'returned')]).toEqual([
      false,
      true,
      true,
    ]);
    expect(correctionBodyOf(against, DRAFT, null)).toBeNull();
    expect(correctionBodyOf(END, { ...DRAFT, to: 'lost', reason: 'Stolen', lostAt: undefined }, null)).toBeNull();
    expect(correctionBodyOf(END, { ...DRAFT, to: 'lost', reason: ' Stolen ' }, null)).toEqual({
      ...{ endId: '6', to: 'lost', reason: 'Stolen', lostAt: '2026-12-28' },
    });
  });

  it('sends no reason or day that was typed for another choice', () => {
    expect(correctionBodyOf(END, { ...DRAFT, reason: 'typed for a loss' }, null)).toEqual({
      endId: '6',
      to: 'on_the_way',
    });
  });

  it('names the returns the server listed, and only for that refusal', () => {
    const refused = contradictionOf(TRACKING_ERROR_CODES.RETURNS_CONTRADICTED, { returns: RETURNS, mayReverse: true });

    expect(refused).toEqual({ returns: RETURNS, mayReverse: true });
    expect(correctionBodyOf(END, DRAFT, refused)).toMatchObject({ reverseReturnIds: ['9'] });
    expect(contradictionOf(TRACKING_ERROR_CODES.END_CHANGED, null)).toBeNull();
  });
});

describe('a parcel the carrier no longer has', () => {
  it('needs nobody to look once it ended', () => {
    const carrierDeletedAt = '2026-12-28T10:00:00Z';

    expect(goneSince({ trackingStatus: 'in-transit', carrierDeletedAt })).toBe(carrierDeletedAt);
    expect(goneSince({ trackingStatus: 'lost', carrierDeletedAt })).toBeNull();
  });
});
