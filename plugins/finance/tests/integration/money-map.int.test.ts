import type { MoneyMapView, PermissionKey } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { collectionsKit } from './collections-kit';
import { DELIVERED, LOST, ON_THE_WAY, RETURNED } from './held-orders-kit';
import { stockedKit } from './outlook-kit';
import { BUY_PRICES, EVERY_KEY, refusalsKit } from './refusals-kit';

const kit = collectionsKit(968);
const { a, b, store, order, fee, moneyMap } = kit;
const { refusedWithoutAWrite, anonymously } = refusalsKit(kit);
const stocked = stockedKit(kit);

const CASH: PermissionKey = 'finance.carrier-cash.view';
const OF_CARRIERS = ['atCarriers', 'lastCollection', 'onTheRoad'];
const OF_STOCK = ['inStock', 'unitsWithoutPrice'];

const shown = async (): Promise<MoneyMapView> => {
  const answer = await moneyMap();
  expect(answer.status, answer.text).toBe(200);
  return answer.body as MoneyMapView;
};

beforeAll(async () => {
  const carrier = await kit.newCarrier();
  await order(a(), carrier, 7_000);
  await fee(a(), carrier, 200);
  await order(a(), carrier, 3_000, ON_THE_WAY);
  await order(a(), carrier, 2_500, `${ON_THE_WAY}, "exchangeCredit" = 1000`);
  await order(a(), carrier, 900, RETURNED);
  await order(a(), carrier, 900, LOST);
  await kit.placed(a(), { total: 900 });
  await stocked('Kaftan', 10, 400);
  await stocked('Scarf', 3);
});

describe('your money right now', () => {
  it('is what carriers owe, what is on the road and what is in stock', async () => {
    await store().asOwner(a());

    const map = await shown();

    expect(map).toMatchObject({
      ...{ atCarriers: '6800', onTheRoad: '4500', inStock: '4000', unitsWithoutPrice: 3 },
      ...{ workingMoney: '15300', lastCollection: null },
    });
    expect(map.wallets).toMatchObject([{ isDefault: true, currency: 'DZD' }]);
  });

  it("holds none of another business's money", async () => {
    await store().asOwner(b());

    expect(await shown()).toMatchObject({
      ...{ atCarriers: '0', onTheRoad: '0', inStock: '0', unitsWithoutPrice: 0, workingMoney: '0' },
      lastCollection: null,
    });
  });

  it.each<[PermissionKey[], string[]]>([
    [[CASH], OF_CARRIERS],
    [[BUY_PRICES], OF_STOCK],
    [
      [BUY_PRICES, 'finance.wallets.view'],
      [...OF_STOCK, 'wallets'],
    ],
    [[CASH, 'finance.wallets.view'], OF_CARRIERS],
    [
      [CASH, BUY_PRICES],
      [...OF_CARRIERS, ...OF_STOCK, 'workingMoney'],
    ],
  ])('shows who holds %j these fields alone: %j', async (keys, fields) => {
    await store().signInAsMember(a(), keys);

    expect(Object.keys(await shown()).sort()).toEqual([...fields].sort());
  });

  it('refuses a caller who is not signed in', async () => {
    await anonymously();

    await refusedWithoutAWrite(moneyMap, 403);
  });

  it('refuses a member with every finance key but the two it takes', async () => {
    await store().signInAsMember(
      a(),
      EVERY_KEY.filter((key) => key !== CASH && key !== BUY_PRICES),
    );

    await refusedWithoutAWrite(moneyMap, 403);
  });

  it('refuses a member with every key on one store of two', async () => {
    await store().signInAsMember(a(), EVERY_KEY, [a().stores[0]]);

    await refusedWithoutAWrite(moneyMap, 403);
  });

  it('tells the last collection, and counts its cash at the carrier no more', async () => {
    const carrier = await kit.newCarrier();
    await store().asOwner(a());
    await order(a(), carrier, 1_000, DELIVERED);
    const { id } = await kit.collected(carrier);

    expect(await shown()).toMatchObject({ atCarriers: '6800', lastCollection: { id, receivedAmount: 1_000 } });
  });
});
