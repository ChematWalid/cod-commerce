import type { CodOrderListItem } from '@cod/plugin-order-intake';
import { describe, expect, it } from 'vitest';
import { trackedRowOf } from '../../infrastructure/tracked-row';
import { REPORTING } from '../fixtures/event-world';

const BESIDE = {
  carrier: null,
  labels: new Map(),
  carrierDeletedAt: null,
  showsPayout: true,
  cameBackAfterPartial: false,
};
const ITEM = { id: '1', storeId: '11', deliveryType: 'home', total: 5_000, collect: 5_000 } as CodOrderListItem;

describe('trackedRowOf', () => {
  it.each([
    ['an ordinary order', 5_000],
    ['an exchange', 1_500],
    ['an exchange its credit covers', 0],
  ])('shows the cash the courier collects for %s', (_case, collect) => {
    const row = trackedRowOf({ ...ITEM, collect }, undefined, BESIDE);

    expect(row.total).toBe(collect);
    expect(row.orderTotal).toBe(5_000);
  });

  it('marks an order the buyer kept a part of, and no other', () => {
    const row = trackedRowOf({ ...ITEM, collect: 2_500, isPartlyAccepted: true }, undefined, BESIDE);

    expect(row).toMatchObject({ isPartlyAccepted: true, total: 2_500, orderTotal: 5_000 });
    expect(trackedRowOf(ITEM, undefined, BESIDE)).not.toHaveProperty('isPartlyAccepted');
  });

  it.each([
    ['its carrier says so', 'Partiel', null, true],
    ['its carrier says another word', 'Livrée', null, false],
    ['its carrier said nothing', null, null, false],
    ['what they kept is recorded', 'Partiel', '900', false],
  ])('asks what the buyer kept when %s: %s, %s → %s', (_case, rawTrackingStatus, acceptanceId, asks) => {
    const carrier = { ...REPORTING, readsAsPartlyAccepted: (word: string) => word === 'Partiel' };
    const item = { ...ITEM, tracking: { rawTrackingStatus, acceptanceId } } as CodOrderListItem;

    expect(trackedRowOf(item, undefined, { ...BESIDE, carrier: carrier as never }).saysPartlyAccepted).toBe(asks);
  });

  it.each([
    ['nothing is recorded', null, true],
    ['the cash it brought in is recorded', '900', false],
  ])('still asks when the parcel came back after that word, while %s: %s → %s', (_case, acceptanceId, asks) => {
    const tracking = { rawTrackingStatus: 'Retour remis', acceptanceId };
    const item = { ...ITEM, tracking } as CodOrderListItem;

    expect(trackedRowOf(item, undefined, { ...BESIDE, cameBackAfterPartial: true }).saysPartlyAccepted).toBe(asks);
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
