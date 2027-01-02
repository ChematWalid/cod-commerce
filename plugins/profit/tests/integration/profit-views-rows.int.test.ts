import { describe, expect, it } from 'vitest';
import { costRows } from '../../../finance/tests/fakes/cost-rows';
import {
  BUSINESS,
  type GivenMoney,
  moneyRows,
  OTHER_BUSINESS,
  STORE,
  together,
} from '../../../finance/tests/fakes/money-rows';
import { financeKit } from '../../../finance/tests/integration/finance-kit';
import { OTHER_STORE, returnIdOf } from '../../../inventory/tests/fakes/order-goods-rows';
import type { GivenRows } from '../../../order-intake/tests/integration/given-rows-kit';
import { type ViewLine, type ViewOrder, type ViewReturn, viewRows } from '../fakes/view-rows';
import { figuresKit, profitsIn } from './view-figures-kit';

const kit = financeKit(1017);
const { products, wilayas, ads } = figuresKit(kit.sql);

const [A, B, PACK] = [11, 12, 13];
const SOLD_BEFORE = '2026-11-10T10:00:00.000Z';

const line = (product: number, worth: number, more: Partial<ViewLine> = {}): ViewLine => ({
  ...{ product, worth, variantId: String(product), quantity: 1, ...more },
});
const order = (lines: readonly ViewLine[], more: Partial<ViewOrder> = {}): ViewOrder => ({
  ...{ lines, end: 'delivered', delivery: 0, costs: { [A]: 0, [B]: 0 }, ...more },
});
const given = (orders: readonly ViewOrder[], money: GivenMoney = {}, costs = {}, business = BUSINESS): GivenRows =>
  together(viewRows(orders, business), moneyRows(money, business), costRows(costs, business));
const rent = (amount: number, storeId?: string) => ({
  expenses: [{ storeId, entries: [{ dueOn: '2026-12-10', amount }] }],
});
const refund = (amount: number, orderId: string, returnId?: string) =>
  ({ kind: 'buyer-refund', order: orderId, returnId, entries: [{ kind: 'payment', amount }] }) as const;

describe('what an order earned, shared over its products', () => {
  const both = [line(A, 2_000), line(B, 1_000)];

  it('gives the delivery and the fees to each by its worth', async () => {
    const fees = { collections: [{ differences: { 'delivery-fees': -90 }, covered: [{ order: '1', amount: 3_500 }] }] };

    expect(profitsIn(await products(given([order(both, { delivery: 500 })], fees)))).toEqual({ 11: 2_273, 12: 1_137 });
  });

  it('gives no goods to a product the buyer refused', async () => {
    const lines = [line(A, 2_000), line(B, 1_000, { accepted: 0 })];
    const rows = await products(given([order(lines)]));

    expect(rows.map(({ key, collected }) => [key, collected]).sort()).toEqual([
      ['11', 2_000],
      ['12', 0],
    ]);
  });

  it('takes a refund from the product that came back, and from none that did not', async () => {
    const units = [
      { line: 1, quantity: 1 },
      { line: 2, quantity: 1 },
    ];
    const back: ViewReturn = { kind: 'after-delivery', units, went: { [A]: { restocked: 1 }, [B]: { missing: 1 } } };
    const reversed: ViewReturn = { ...back, state: 'reversed' };
    const dues = [refund(2_000, '1', returnIdOf('1'))];

    for (const came of [back, reversed]) {
      expect(profitsIn(await products(given([order(both, { returns: [came] })], { dues })))).toEqual({
        11: 0,
        12: 1_000,
      });
    }
  });

  it('takes what a carrier never paid from the products the buyer kept', async () => {
    const lines = [line(A, 2_000), line(B, 1_000, { accepted: 0 })];
    const unpaid = { collections: [{ covered: [{ order: '1', amount: 2_500, isUnpaid: true }] }] };

    expect(profitsIn(await products(given([order(lines, { delivery: 500 })], unpaid)))).toEqual({ 11: -167, 12: 167 });
  });

  it('is incomplete only for the product without a buy price, and keeps what no product is known of in a row', async () => {
    const lines = [line(A, 2_000), { ...line(B, 1_000), product: null }];
    const rows = await products(given([order(lines, { costs: { [A]: 700 } })]));

    expect(rows.map(({ key, isOutside, isIncomplete }) => [key, isOutside, isIncomplete]).sort()).toEqual([
      [null, false, true],
      ['11', false, false],
    ]);
  });

  it('goes by units when all are worth nothing', async () => {
    const gifts = [line(A, 0, { quantity: 3 }), line(B, 0)];

    expect(profitsIn(await products(given([order(gifts, { delivery: 401 })])))).toEqual({ 11: 300, 12: 101 });
  });

  it('gives the cost of a returned unit back to the pack it was sold in', async () => {
    const lines = [line(A, 1_000, { variantId: '7' }), line(PACK, 1_000, { variantId: '7', isPacked: true })];
    const returns: ViewReturn[] = [
      { kind: 'after-delivery', units: [{ line: 2, quantity: 1 }], went: { 7: { restocked: 1 } } },
    ];

    expect(profitsIn(await products(given([order(lines, { costs: { 7: 700 }, returns })])))).toEqual({
      11: 300,
      13: 1_000,
    });
  });
});

describe('an exchange of A for B', () => {
  interface Exchanged {
    readonly credit?: number;
    readonly came?: Partial<ViewReturn>;
    readonly original?: Partial<ViewOrder>;
  }
  const exchanged = ({ credit = 3_000, came = {}, original = {} }: Exchanged = {}): readonly ViewOrder[] => {
    const replaced: ViewReturn = {
      ...{ kind: 'exchange', exchangedFor: '2', units: [{ line: 1, quantity: 1 }], went: { [A]: { restocked: 1 } } },
      ...came,
    };
    const first = order([line(A, credit)], { costs: { [A]: 1_200 }, returns: [replaced], adId: 'ad-1', ...original });
    const cash = { exchangeCredit: credit };
    return [first, order([line(B, 2_000)], { delivery: 500, costs: { [B]: 800 }, exchangeOf: '1', cash })];
  };
  const owed = { dues: [refund(500, '2')] };

  it.each([
    ['pays B with what was paid for A', exchanged(), owed],
    ['does so with a credit below the price of B', exchanged({ credit: 1_000 }), {}],
    [
      'does so when A was refunded before the exchange was found',
      exchanged(),
      { dues: [refund(500, '1', returnIdOf('1'))] },
    ],
  ])('%s', async (_case, orders, money) => {
    expect(profitsIn(await products(given(orders, money)))).toEqual({ 11: 0, 12: 1_700 });
  });

  it.each(['open', 'void'] as const)('collects the same while the return of A is %s', async (state) => {
    const rows = await products(given(exchanged({ came: { state, went: {} } }), owed));

    expect(rows.map(({ key, collected, profit }) => [key, collected, profit]).sort()).toEqual([
      ['11', 500, -1_200],
      ['12', 2_000, 1_700],
    ]);
  });

  it('moves nothing when A was never paid', async () => {
    const orders = exchanged({ original: { end: 'away', returns: [] } });

    expect(profitsIn(await products(given(orders)))).toEqual({ 11: 0, 12: -800 });
  });

  it('counts under the ad that brought A, and as no other order', async () => {
    expect(await ads(given(exchanged(), owed), String(B))).toMatchObject([
      { key: 'ad-1', profit: 1_700, placed: 0, delivered: 0 },
    ]);
  });

  it('bears shared costs by the cash it brought, and A by none', async () => {
    const orders = exchanged({ credit: 1_000, original: { endedAt: SOLD_BEFORE } });
    const before = profitsIn(await products(given(orders, {}, rent(3_000))));

    expect(before).toEqual({ 11: 200, 12: 1_700, outside: -3_000 });
    expect(profitsIn(await products(given(orders, {}, rent(3_000)), true))).toEqual({
      11: 200,
      12: -1_300,
      outside: 0,
    });
  });

  it('leaves shared costs where they are when only credit was used', async () => {
    const orders = exchanged({ original: { endedAt: SOLD_BEFORE } });

    expect(profitsIn(await products(given(orders, owed, rent(3_000)), true))).toMatchObject({ outside: -3_000 });
  });
});

describe('the costs no product carries', () => {
  const twoOrders = [order([line(A, 2_000)]), order([line(B, 1_000)], { storeId: OTHER_STORE })];

  it('are shared over the products by the goods they sold', async () => {
    const rows = given(twoOrders, {}, rent(3_000));

    expect(profitsIn(await products(rows))).toEqual({ 11: 2_000, 12: 1_000, outside: -3_000 });
    expect(profitsIn(await products(rows, true))).toEqual({ 11: 0, 12: 0, outside: 0 });
  });

  it('of a store are shared over its own products', async () => {
    expect(profitsIn(await products(given(twoOrders, {}, rent(3_000, STORE)), true))).toEqual({
      ...{ 11: -1_000, 12: 1_000, outside: 0 },
    });
  });

  it('stay where they are while nothing is collected', async () => {
    expect(profitsIn(await products(given([], {}, rent(3_000)), true))).toEqual({ outside: -3_000 });
  });
});

describe('the parts of one product', () => {
  const adOrder = (adId?: string, more: Partial<ViewOrder> = {}) => order([line(A, 1_000)], { adId, ...more });
  const spends = [
    { spentOn: '2026-12-10', amount: 2_000, storeId: STORE, productId: A, adId: 'ad-1' },
    { spentOn: '2026-12-10', amount: 300, storeId: STORE, productId: A },
  ];

  it('are its ads, what was spent on each, and the orders no ad brought', async () => {
    const orders = [
      ...[adOrder('ad-1'), adOrder('ad-1', { end: 'away' }), adOrder('ad-1', { end: 'returned' })],
      ...[adOrder('ad-1', { end: 'away' }), adOrder('ad-1', { end: 'away', isSpam: true }), adOrder('ad-2'), adOrder()],
      order([line(A, 1_000)], { foundFor: '2' }),
    ];
    const rows = await ads(given(orders, {}, { spends }), String(A));

    const told = rows.map(({ key, isOutside, ...row }) => [
      ...[isOutside ? 'outside' : key, row.placed, row.delivered, row.cameBack, row.adCost, row.profit],
    ]);
    expect(told.sort()).toEqual([
      [null, 1, 1, 0, null, 1_000],
      ['ad-1', 4, 2, 1, 2_000, 0],
      ['ad-2', 1, 1, 0, null, 1_000],
      ['outside', 0, 0, 0, 300, -300],
    ]);
  });

  it('are its wilayas, with what names no order apart', async () => {
    const orders = [
      adOrder(),
      adOrder(undefined, { wilaya: '31' }),
      adOrder(undefined, { wilaya: '31', end: 'returned' }),
    ];
    const rows = await wilayas(given(orders, {}, { spends }), String(A));

    expect(rows.map(({ key, delivered, cameBack, profit }) => [key, delivered, cameBack, profit]).sort()).toEqual([
      [null, 0, 0, -2_300],
      ['16', 1, 0, 1_000],
      ['31', 1, 1, 1_000],
    ]);
  });
});

it("holds nothing of another business's, also with the same rows", async () => {
  const orders = [order([line(A, 2_000)], { adId: 'ad-1' })];
  const ours = given(orders, {}, rent(3_000));
  const both = together(ours, given(orders, {}, rent(700), OTHER_BUSINESS));

  for (const read of [
    products,
    (rows: GivenRows) => wilayas(rows, String(A)),
    (rows: GivenRows) => ads(rows, String(A)),
  ]) {
    expect(await read(both)).toEqual(await read(ours));
  }
});
