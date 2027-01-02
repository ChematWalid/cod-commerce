import { describe, expect, it } from 'vitest';
import { BUSINESS, OTHER_BUSINESS, STORE, together } from '../../../finance/tests/fakes/money-rows';
import { financeKit } from '../../../finance/tests/integration/finance-kit';
import { OTHER_STORE, returnIdOf } from '../../../inventory/tests/fakes/order-goods-rows';
import type { GivenRows } from '../../../order-intake/tests/integration/given-rows-kit';
import { A, B, given, line, order, PACK, refund, rent } from '../fakes/view-cases';
import type { ViewOrder, ViewReturn } from '../fakes/view-rows';
import { figuresKit, profitsIn } from './view-figures-kit';

const kit = financeKit(1017);
const { products, wilayas, ads } = figuresKit(kit.sql);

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

  it('takes a refund by the units that came back and were paid, not by the one refused at the door', async () => {
    const back: ViewReturn = {
      ...{ kind: 'after-delivery', went: { [A]: { restocked: 2 }, [B]: { restocked: 1 } } },
      units: [
        { line: 1, quantity: 2, refused: 1 },
        { line: 2, quantity: 1 },
      ],
    };
    const lines = [line(A, 2_000, { quantity: 2, accepted: 1 }), line(B, 1_000)];
    const dues = [refund(2_000, '1', returnIdOf('1'))];

    expect(profitsIn(await products(given([order(lines, { returns: [back] })], { dues })))).toEqual({ 11: 0, 12: 0 });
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

  it('takes the loss of a damaged part from the pack it was in, and not from the same thing sold alone', async () => {
    const lines = [line(A, 1_000, { variantId: '7' }), line(PACK, 1_000, { variantId: '7', isPacked: true })];
    const returns: ViewReturn[] = [
      { kind: 'undelivered', units: [{ line: 2, quantity: 1 }], went: { 7: { damaged: 1 } } },
    ];
    const rows = await products(given([order(lines, { end: 'returned', costs: { 7: 700 }, returns })]));

    expect(profitsIn(rows)).toEqual({ 11: 0, 13: -700 });
  });
});

describe('a lost order whose goods are on no record', () => {
  const lost = order([line(A, 2_000), line(B, 1_000)], {
    ...{ end: 'lost', hasNoMoves: true, hasNoGoodsOut: true, wilaya: '31' },
  });
  const told = (rows: Awaited<ReturnType<typeof products>>) =>
    rows.map(({ key, isOutside, isIncomplete }) => [key, isOutside, isIncomplete]).sort();

  it('leaves each of its products and its wilaya incomplete, and no other', async () => {
    const rows = given([lost, order([line(PACK, 500)], { costs: { [PACK]: 100 } })]);

    expect(told(await products(rows))).toEqual([
      ['11', false, true],
      ['12', false, true],
      ['13', false, false],
    ]);
    expect(told(await wilayas(rows, String(A)))).toEqual([['31', false, true]]);
  });
});

describe('the costs no product carries', () => {
  const twoOrders = [order([line(A, 2_000)]), order([line(B, 1_000)], { storeId: OTHER_STORE })];
  const withStolen = (unit: { readonly unitCost: number | null; readonly productId: number | null }): GivenRows => {
    const stolen = {
      ...{ businessId: BUSINESS, storeId: STORE, bucket: 'shelf', reason: 'theft_or_loss', direction: 'out' },
      ...{ quantity: 1, recordedAt: '2026-12-15T10:00:00.000Z', ...unit },
    };
    return together(given(twoOrders), { inventory_movement: [stolen] });
  };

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

  it('leave the products that share a cost without a price incomplete, and those of another store not', async () => {
    const rows = withStolen({ unitCost: null, productId: null });
    const incomplete = async (isSpread: boolean) =>
      (await products(rows, isSpread)).filter(({ isIncomplete }) => isIncomplete).map(({ key }) => key);

    expect(await incomplete(false)).toEqual([null]);
    expect((await incomplete(true)).sort()).toEqual(['11', null]);
  });

  it.each([
    ['wilayas', wilayas],
    ['ads', ads],
  ])('leave what no order cost incomplete among the %s of a product stolen without a price', async (_view, read) => {
    const isRestIncomplete = async (unitCost: number | null) =>
      (await read(withStolen({ unitCost, productId: A }), String(A)))
        .map(({ isOutside, isIncomplete }) => [isOutside, isIncomplete])
        .sort();

    expect(await isRestIncomplete(null)).toEqual([
      [false, false],
      [true, true],
    ]);
    expect(await isRestIncomplete(900)).toEqual([
      [false, false],
      [true, false],
    ]);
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
