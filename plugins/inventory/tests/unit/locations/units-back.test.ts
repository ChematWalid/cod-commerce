import { describe, expect, it } from 'vitest';
import { countsAt } from '../../fakes/bucket-counts';
import {
  COUNTED_AT,
  COUNTED_LATER_AT,
  DEPOT,
  foundUnitsWorld,
  type Given,
  MAIN,
  moveOf,
  outWith,
} from '../../fakes/found-units-world';
import { CALLER } from '../../fakes/stock-world';

const PARCEL = {
  ...{ parcelId: '5', storeId: CALLER.storeId, codOrderId: '1001', fulfilmentId: '70', originId: DEPOT },
  actorId: 3,
};
const SHIRT = { variantId: '42', name: 'Product 42', countedAt: COUNTED_AT.toISOString() };
const saidOf = (wasBack: boolean, countedAt = SHIRT.countedAt) => ({ variantId: '42', countedAt, wasBack });

async function backWith(given: Given, wereBackAtCount = [] as ReturnType<typeof saidOf>[]) {
  const { unitsBack, journal } = foundUnitsWorld(given);
  const parcel = { ...PARCEL, otherParcelIds: Object.keys(given.others ?? {}) };
  const asked = await unitsBack.countedSince(CALLER.scope, parcel);
  const outcome = await unitsBack.backOnShelf(CALLER.scope, { ...parcel, wereBackAtCount });
  return { asked, outcome, moved: journal.map(({ quantity, links }) => [quantity, links.locationId]), journal };
}

describe('the goods of a parcel dealt with by hand, when they came back', () => {
  it('are asked about by product when a count left them out, and go back where they left from when it was too early', async () => {
    const { asked, outcome, journal } = await backWith({}, [saidOf(false)]);

    expect(asked).toEqual([SHIRT]);
    expect(outcome).toEqual({ kind: 'settled', products: [{ name: 'Product 42', wasBack: false }] });
    expect(journal).toMatchObject([
      {
        ...{ item: { variantId: '42', name: 'Product 42', sku: 'SKU-42' }, bucket: 'shelf', direction: 'in' },
        ...{ reason: 'return_restocked', quantity: 2, unitCost: 900, actorId: 3 },
        links: { codOrderId: '1001', locationId: DEPOT },
      },
    ]);
  });

  it('move nothing when the count already had them', async () => {
    const { outcome, moved } = await backWith({}, [saidOf(true)]);

    expect([outcome, moved]).toEqual([{ kind: 'settled', products: [{ name: 'Product 42', wasBack: true }] }, []]);
  });

  it.each<[string, Given]>([
    ['nobody counted since', { counts: countsAt({ [DEPOT]: 1 }) }],
    ['only another location was counted since', { counts: countsAt({ [DEPOT]: 1, [MAIN]: 3 }) }],
    ['the product was deleted', { deleted: ['42'] }],
    ['the product is no longer counted', { isCountedNow: false }],
    ['its fulfilment gave nothing back and no other parcel left with it', { earlier: [moveOf(2)] }],
  ])('need no answer and move nothing when %s', async (_name, given) => {
    const { asked, outcome, moved } = await backWith(given);

    expect([asked, outcome, moved]).toEqual([[], { kind: 'settled', products: [] }, []]);
  });

  it.each([
    ['an answer is missing', []],
    ['the answer is about an older count', [saidOf(false, '2026-12-24T08:00:00.000Z')]],
    ['a product nobody asked about is answered too', [saidOf(false), { ...saidOf(false), variantId: '43' }]],
  ])('move nothing when %s, and the counts are named again', async (_name, said) => {
    const { outcome, moved } = await backWith({}, said);

    expect([outcome, moved]).toEqual([{ kind: 'countedSince', products: [SHIRT] }, []]);
  });

  it('are asked about once for two locations, with the newest count, and the answer holds for both', async () => {
    const places = [MAIN, DEPOT].map((locationId) => ({ locationId, units: 1 }));
    const back = moveOf(-2, { places: places.map((at) => ({ ...at, units: -at.units })) });
    const given = { earlier: [moveOf(2, { places }), back], counts: countsAt({ [DEPOT]: 2, [MAIN]: 3 }) };
    const countedAt = COUNTED_LATER_AT.toISOString();

    const { asked, moved } = await backWith(given, [saidOf(false, countedAt)]);

    expect(asked).toEqual([{ ...SHIRT, countedAt }]);
    expect(moved).toEqual([
      [1, MAIN],
      [1, DEPOT],
    ]);
  });

  it('go back for this parcel alone when another one left with the same fulfilment', async () => {
    const given = { others: { '6': [outWith('70', 1)] }, earlier: [moveOf(2)] };

    const { asked, moved } = await backWith(given, [saidOf(false)]);

    expect([asked, moved]).toEqual([[SHIRT], [[2, DEPOT]]]);
  });

  it('go to the default location when theirs was closed', async () => {
    expect((await backWith({ isDepotOpen: false }, [saidOf(false)])).moved).toEqual([[2, MAIN]]);
  });
});
