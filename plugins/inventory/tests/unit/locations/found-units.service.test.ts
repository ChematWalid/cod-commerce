import { describe, expect, it } from 'vitest';
import { FoundUnits } from '../../../application/locations/found-units.service';
import type { BucketCounts, MovementDraft } from '../../../domain/ports/movement-recorder.port';
import type { PlacedMove } from '../../../domain/ports/placed-moves.port';
import { countsAt, wholeCounts } from '../../fakes/bucket-counts';
import { CALLER } from '../../fakes/stock-world';

const MAIN = '5';
const DEPOT = '8';
const moveOf = (units: number, more: Partial<PlacedMove> = {}): PlacedMove => ({
  ...{ movementId: '1', variantId: '42', units, isCounted: true, unitCost: 900, shelfCounts: 1, retakenCounts: null },
  places: [{ locationId: DEPOT, units }],
  ...more,
});

interface Given {
  readonly earlier?: readonly PlacedMove[];
  readonly taken?: readonly PlacedMove[];
  readonly counts?: BucketCounts;
  readonly isCountedNow?: boolean;
  readonly wasSentAgain?: boolean;
}

async function keptOf({
  counts = countsAt({ [DEPOT]: 2 }),
  isCountedNow = true,
  wasSentAgain = false,
  ...given
}: Given) {
  const { earlier = [moveOf(2), moveOf(-2)], taken = [moveOf(2)] } = given;
  const journal: MovementDraft[] = [];
  const service = new FoundUnits({
    placed: { ofFulfilment: (_store, id) => Promise.resolve(id === '70' ? earlier : taken) },
    locks: {
      order: () => Promise.resolve({ names: new Map([['42', 'Shirt']]), lostEndId: null, place: 'away' }),
      stock: (_scope, ids) => Promise.resolve(new Map(ids.map((id) => [id, `SKU-${id}`]))),
    },
    items: { countsOf: (_scope, { variantId }) => Promise.resolve(variantId === '42' ? counts : wholeCounts()) },
    shelf: { variantOf: () => Promise.resolve({ productId: '3', isCounted: isCountedNow }) },
    movements: { record: (_scope, draft) => Promise.resolve(void journal.push(draft)) },
  });
  const ids = { storeId: '11', codOrderId: '2001', leftWith: '70', fulfilmentId: '90', originId: DEPOT };
  await service.keepCounted(CALLER.scope, { ...ids, wasSentAgain });
  return journal;
}
const unitsOf = async (given: Given) =>
  (await keptOf(given)).map(({ item, quantity, links }) => [item.variantId, quantity, links.locationId]);

describe('units found at the carrier after they were given back', () => {
  it('go back on the shelf a count left them out of, with the reason and what they cost', async () => {
    expect(await keptOf({})).toEqual([
      {
        ...{ item: { storeId: '11', variantId: '42', name: 'Shirt', sku: 'SKU-42' }, bucket: 'shelf' },
        ...{ direction: 'in', reason: 'found_after_count', quantity: 2, unitCost: 900, actorId: null },
        links: { codOrderId: '2001', locationId: DEPOT },
      },
    ]);
  });

  it.each<[string, Given]>([
    ['nobody counted since', { counts: countsAt({ [DEPOT]: 1 }) }],
    ['only another location was counted', { counts: countsAt({ [MAIN]: 2 }) }],
    ['the product is no longer counted', { isCountedNow: false }],
    ['they never came back to the shelf', { earlier: [moveOf(2)] }],
    ['the units taken now were not counted', { taken: [moveOf(2, { isCounted: false, places: [] })] }],
  ])('stay taken from the shelf when %s', async (_name, given) => {
    expect(await unitsOf(given)).toEqual([]);
  });

  it('go back only for the location that was counted, and first to that one', async () => {
    const places = [1, 1].map((units, index) => ({ locationId: index === 0 ? MAIN : DEPOT, units }));
    const earlier = [moveOf(2), moveOf(-2, { places: places.map((at) => ({ ...at, units: -at.units })) })];

    expect(await unitsOf({ earlier, taken: [moveOf(2, { places })] })).toEqual([['42', 1, DEPOT]]);
  });

  it('are judged for each product of a pack by itself', async () => {
    const other = { variantId: '43' };
    const earlier = [moveOf(2), moveOf(-2), moveOf(1, other), moveOf(-1, other)];

    expect(await unitsOf({ earlier, taken: [moveOf(2), moveOf(1, other)] })).toEqual([['42', 2, DEPOT]]);
  });

  it('go back when the product began to be counted only after they left', async () => {
    const uncounted = { isCounted: false, shelfCounts: 0, places: [] };

    expect(await unitsOf({ earlier: [moveOf(2, uncounted), moveOf(-2, uncounted)] })).toEqual([['42', 2, DEPOT]]);
  });
});

describe('units found at the carrier after the order was sent again', () => {
  const sentAgain = (retakenCounts: number | null, counts?: BucketCounts) =>
    unitsOf({ wasSentAgain: true, earlier: [moveOf(2, { retakenCounts })], ...(counts && { counts }) });

  it('go back on the shelf when it was counted since the second parcel took the units', async () => {
    expect(await sentAgain(1)).toEqual([['42', 2, DEPOT]]);
  });

  it('stay taken when the last count was before the second parcel', async () => {
    expect(await sentAgain(2)).toEqual([]);
  });

  it('stay taken when a dispatch from before the update says nothing of the counts', async () => {
    expect(await sentAgain(null, wholeCounts(9))).toEqual([]);
  });
});
