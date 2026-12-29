import type { CodOrderListItem } from '@cod/plugin-order-intake';
import { describe, expect, it } from 'vitest';
import { trackedRowOf } from '../../infrastructure/tracked-row';

const BESIDE = { carrier: null, labels: new Map(), carrierDeletedAt: null, showsPayout: true };
const ITEM = { id: '1', storeId: '11', deliveryType: 'home', total: 5_000, collect: 5_000 } as CodOrderListItem;

describe('trackedRowOf', () => {
  it.each([
    ['an ordinary order', 5_000],
    ['an exchange', 1_500],
    ['an exchange its credit covers', 0],
  ])('shows the cash the courier collects for %s', (_case, collect) => {
    const row = trackedRowOf({ ...ITEM, collect }, undefined, BESIDE);

    expect(row.total).toBe(collect);
  });

  it.each(['awaiting', 'paid', 'withdrawn', null] as const)(
    'says the payout %s to who sees the carrier cash, and to nobody else',
    (payoutState) => {
      const item = { ...ITEM, tracking: { payoutState } } as CodOrderListItem;

      expect(trackedRowOf(item, undefined, BESIDE).payoutState).toBe(payoutState);
      expect(trackedRowOf(item, undefined, { ...BESIDE, showsPayout: false })).not.toHaveProperty('payoutState');
    },
  );
});
