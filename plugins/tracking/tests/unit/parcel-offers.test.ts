import type { TrackingRow } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { TrackingListService } from '../../application/tracking-list.service';
import type { TrackedOrder, TrackingGrants, TrackingReads } from '../../domain/ports/tracking-reads.port';
import { NOW, PARCEL, REPORTING } from '../fixtures/event-world';

const GRANTS: TrackingGrants = {
  ...{ update: true, deliver: true, markLost: true, correctEnd: true, recordAcceptance: true, reverseReturns: true },
  ...{ dispatch: true, print: true, refresh: true },
};
const CARRIER = { ...REPORTING, validation: false, undispatch: false };
const PARTLY = { ...CARRIER, readsAsPartlyAccepted: (word: string) => word === 'Partiel' };

function detailOf(
  { row = {}, ...order }: Partial<Omit<TrackedOrder, 'row'>> & { readonly row?: Partial<TrackingRow> },
  grants: Partial<TrackingGrants> = {},
) {
  const found = {
    row: { id: '1', status: 'Shipped', trackingStatus: 'in-transit', ...row },
    ...{
      text: { address: null, buyerNote: null },
      check: null,
      parcel: { ...PARCEL, wasPartlyAccepted: false },
      acceptance: null,
    },
    ...{ capabilities: CARRIER, ...order },
  };
  const reads = {
    one: () => Promise.resolve(found),
    history: () => Promise.resolve([]),
    ends: () => Promise.resolve({ end: null, corrections: [], countedSince: [], silence: { days: 14, now: NOW } }),
    grants: () => Promise.resolve({ ...GRANTS, ...grants }),
  } as unknown as TrackingReads<null>;
  return new TrackingListService(reads).detail(null, '1');
}

describe('what the drawer offers for a parcel the buyer kept part of', () => {
  const partial = { capabilities: PARTLY, parcel: { ...PARCEL, wasPartlyAccepted: true, rawStatus: 'Partiel' } };

  it('is to mark it delivered, and no other stage', async () => {
    expect(await detailOf(partial)).toMatchObject({ canDeliver: true, canReturn: false, canUpdateStatus: false });
  });

  it.each([
    [
      'its carrier says another word',
      { ...partial, parcel: { ...PARCEL, wasPartlyAccepted: true, rawStatus: 'En livraison' } },
      {},
    ],
    ['the word is of another carrier', { ...partial, capabilities: CARRIER }, {}],
    ['the parcel ended', { ...partial, row: { trackingStatus: 'delivered' } }, {}],
    ['the member may not mark deliveries', partial, { deliver: false }],
  ] as const)('is not to mark it delivered when %s', async (_case, order, grants) => {
    expect(await detailOf(order, grants)).toMatchObject({ canDeliver: false });
  });
});

describe('recording what the buyer kept', () => {
  it.each([
    ['delivered', { trackingStatus: 'delivered' }, true],
    ['that came back', { trackingStatus: 'returned', status: 'Returned' }, true],
    ['marked delivered while its parcel travels', { status: 'Delivered' }, false],
    ['marked delivered with its parcel lost', { status: 'Delivered', trackingStatus: 'lost' }, false],
    ['on its way', {}, false],
    ['lost', { trackingStatus: 'lost' }, false],
  ] as const)('is offered by where the order stands: %s', async (_case, row, isOffered) => {
    expect(await detailOf({ row })).toMatchObject({ canRecordAcceptance: isOffered, acceptance: null });
  });

  it('is offered on an order marked delivered that has no parcel', async () => {
    const detail = await detailOf({ row: { status: 'Delivered', trackingStatus: null }, parcel: null });

    expect(detail.canRecordAcceptance).toBe(true);
  });

  it('is offered to nobody without the permission', async () => {
    const detail = await detailOf({ row: { trackingStatus: 'delivered' } }, { recordAcceptance: false });

    expect(detail.canRecordAcceptance).toBe(false);
  });

  it('is not offered again once recorded, and the cash is shown', async () => {
    const detail = await detailOf({ row: { trackingStatus: 'delivered' }, acceptance: { cash: 2_500 } });

    expect(detail).toMatchObject({ canRecordAcceptance: false, acceptance: { cash: 2_500 } });
  });
});
