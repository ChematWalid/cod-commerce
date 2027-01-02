import { describe, expect, it } from 'vitest';
import { countsAt } from '../../fakes/bucket-counts';
import { DEPOT, foundUnitsWorld, type Given, MAIN, moveOf, outWith } from '../../fakes/found-units-world';
import { CALLER } from '../../fakes/stock-world';

async function goneOf(given: Given) {
  const { units, journal } = foundUnitsWorld({ counts: countsAt({ [DEPOT]: 1 }), ...given });
  const parcel = { parcelId: '5', storeId: CALLER.storeId, codOrderId: '1001', fulfilmentId: '70', originId: DEPOT };
  await units.goneForGood(CALLER.scope, { ...parcel, otherParcelIds: Object.keys(given.others ?? {}), actorId: 3 });
  return journal;
}
const unitsOf = async (given: Given) =>
  (await goneOf(given)).map(({ item, quantity, links }) => [item.variantId, quantity, links.locationId]);

describe('the units of a parcel dealt with by hand, when its goods did not come back', () => {
  it('leave the shelf as a loss, by the member, for what they had cost', async () => {
    expect(await goneOf({})).toMatchObject([
      {
        ...{ item: { variantId: '42' }, bucket: 'shelf', direction: 'out', reason: 'theft_or_loss', quantity: 2 },
        ...{ unitCost: 900, actorId: 3, links: { codOrderId: '1001', locationId: DEPOT } },
      },
    ]);
  });

  it.each<[string, Given]>([
    ['a count left them out since', { counts: countsAt({ [DEPOT]: 2 }) }],
    ['another parcel still holds them, so none came back to the shelf', { earlier: [moveOf(2)] }],
    ['the product is no longer counted', { isCountedNow: false }],
  ])('are left alone when %s', async (_name, given) => {
    expect(await unitsOf(given)).toEqual([]);
  });

  it('are only those a count of their own location did not leave out', async () => {
    const places = [MAIN, DEPOT].map((locationId) => ({ locationId, units: 1 }));
    const earlier = [moveOf(2), moveOf(-2, { places: places.map((at) => ({ ...at, units: -at.units })) })];

    expect(await unitsOf({ earlier, counts: countsAt({ [DEPOT]: 2 }) })).toEqual([['42', 1, MAIN]]);
  });

  it.each<[string, Given, unknown[]]>([
    [
      'was emptied since',
      { atDepot: 1 },
      [
        ['42', 1, DEPOT],
        ['42', 1, MAIN],
      ],
    ],
    ['was closed since', { isDepotOpen: false }, [['42', 2, MAIN]]],
  ])('leave from the rest of the store when their location %s', async (_name, given, gone) => {
    expect(await unitsOf(given)).toEqual(gone);
  });

  it('are judged for each product by itself, a deleted one too', async () => {
    const other = { variantId: '43', places: [{ locationId: MAIN, units: 1 }] };
    const back = { ...other, places: [{ locationId: MAIN, units: -1 }] };
    const earlier = [moveOf(2), moveOf(-2), moveOf(1, other), moveOf(-1, back)];

    expect(await unitsOf({ earlier, outs: [outWith('70')], counts: countsAt({ [DEPOT]: 2 }) })).toEqual([
      ['43', 1, MAIN],
    ]);
  });
});
