import { describe, expect, it } from 'vitest';
import { CompensationListService } from '../../application/dues/compensation-list.service';
import { compensationView } from '../../application/dues/compensation-view';
import { compensationWorld, LOST_AT } from '../fakes/compensation-world';
import { CALLER } from '../fakes/wallet-world';

const { scope } = CALLER;
const PAGE = { limit: 20 };

async function listing() {
  const world = compensationWorld();
  await world.cases.heardLost('l1');
  const list = new CompensationListService(world.ports);
  const page = (seesBuyPrices: boolean, limit = PAGE.limit) =>
    list.page(scope, { state: 'owed' }, { limit }, { seesBuyPrices });
  return { ...world, page };
}

describe('the list of compensations', () => {
  it('shows who owes for which parcel, and that nobody typed an amount yet', async () => {
    const { page, firstId, carrierAccountId } = await listing();

    const { rows, next, total } = await page(false);

    expect(rows.map(compensationView)).toEqual([
      {
        ...{ id: firstId(), storeId: '5', codOrderId: '10', orderNumber: 'N-10', parcelId: '71', carrierAccountId },
        ...{ lostAt: LOST_AT.toISOString(), state: 'owed', isReversed: false, amount: null, received: 0 },
        ...{ givenBack: 0, kept: 0, left: null, entries: [] },
      },
    ]);
    expect([next, total]).toEqual([null, '0']);
  });

  it.each([
    [2_500, 2_500],
    [null, null],
    [undefined, null],
  ])('gives the buy price %s as %s, and none at all to who may not see it', async (cost, shown) => {
    const { page, goodsCosts } = await listing();
    if (cost !== undefined) goodsCosts.set('10', cost);

    const [seen, hidden] = [await page(true), await page(false)];

    expect(seen.rows.map(compensationView)).toMatchObject([{ goodsCost: shown }]);
    expect(hidden.rows.map(compensationView)[0]).not.toHaveProperty('goodsCost');
  });

  it('goes on from a row with no amount as from one that is ahead of the dates', async () => {
    const { page, cases } = await listing();
    await cases.heardLost('l2');

    const { next } = await page(false, 1);

    expect(next).toMatchObject({ occurredAt: LOST_AT, isAhead: true });
  });
});
