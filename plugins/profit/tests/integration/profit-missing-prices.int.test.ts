import { INVENTORY_ROUTES as R, type MissingCostsPage, PACKAGING_ROUTES } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { AROUND_NOW, groupIn, profitKit } from './profit-kit';

const kit = profitKit(871);
const { a, b, health, keyed, report, stolen, store } = kit;

const missingIn = async (range: Readonly<Record<string, string>> = AROUND_NOW): Promise<MissingCostsPage> => {
  const answer = await store().rest('GET', `${R.missingOrderCosts}?${new URLSearchParams(range).toString()}`);
  expect(answer.status, answer.text).toBe(200);
  return answer.body as MissingCostsPage;
};
const fill = async (body: object): Promise<void> => {
  const { status, text } = await keyed(R.fillOrderCosts, body);
  expect(status, text).toBe(204);
};
const lossOf = async () => {
  const pnl = await report(AROUND_NOW);
  return { missing: pnl.missingCount, goods: groupIn(pnl, 'goods')?.amount ?? 0, net: pnl.netProfit.amount };
};
const boxesStolen = async (units: number): Promise<string> => {
  const made = await keyed(PACKAGING_ROUTES.all, { name: 'Box', quantity: 9, productIds: [] });
  expect(made.status, made.text).toBe(201);
  const { id } = JSON.parse(made.text) as { id: string };
  const path = PACKAGING_ROUTES.adjust.replace(':id', id);
  const { status, text } = await keyed(path, { delta: -units, reason: 'theft_or_loss' });
  expect(status, text).toBe(204);
  return id;
};

describe('a profit with a missing buy price', () => {
  beforeAll(() => store().asOwner(a()));

  it('is complete, with a loss of 2 700, once 3 stolen units have their price of 900', async () => {
    const variantId = await stolen('Three stolen without a price', 3);
    const [before, asked, listed] = [await lossOf(), (await health(AROUND_NOW)).items, await missingIn()];

    await fill({ variantId, unitCost: 900, seen: 1 });

    expect(before).toEqual({ missing: 1, goods: 0, net: 0 });
    expect(asked).toEqual([{ key: 'buy-prices', count: 1 }]);
    expect(listed.items).toMatchObject([{ variantId, lostUnits: 3, missing: 1 }]);
    expect(await lossOf()).toEqual({ missing: 0, goods: -2_700, net: -2_700 });
    expect(await missingIn()).toMatchObject({ items: [], packagings: [] });
  });

  it('is complete, with 120 more lost, once 3 stolen boxes have their price of 40', async () => {
    const packagingId = await boxesStolen(3);
    const [before, asked, listed] = [await lossOf(), (await health(AROUND_NOW)).items, await missingIn()];

    await fill({ packagingId, unitCost: 40, seen: 1 });

    expect(before).toEqual({ missing: 1, goods: -2_700, net: -2_700 });
    expect(asked).toEqual([{ key: 'buy-prices', count: 1, packagings: 1 }]);
    expect(listed.packagings).toMatchObject([{ packagingId, lostUnits: 3, missing: 1 }]);
    expect(await lossOf()).toEqual({ missing: 0, goods: -2_820, net: -2_820 });
    expect((await missingIn()).packagings).toEqual([]);
  });

  it("is not another business's to see or to answer", async () => {
    const variantId = await stolen('Of the first business', 1);
    await store().asOwner(b());

    const [theirs, foreign] = [await missingIn(), await keyed(R.fillOrderCosts, { variantId, unitCost: 1, seen: 1 })];
    await store().asOwner(a());

    expect([theirs.items, foreign.status]).toEqual([[], 404]);
    expect((await missingIn()).items).toMatchObject([{ variantId }]);
  });
});
