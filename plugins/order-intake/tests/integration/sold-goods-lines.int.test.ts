import {
  acceptedTotalOf,
  type CodOrderState,
  type CollectedCashFacts,
  collectedCashOf,
  paidSplitOf,
  reachedBuyer,
} from '@cod/shared';
import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { orderUnitsOf } from '../../domain/order-units';
import { orderUnitsWorthSql, soldGoodsSql } from '../../index';
import { projectionKit } from './cod-order-projection-kit';
import { type GivenRows, overRows, sameNumbers } from './given-rows-kit';
import { orderIntakeTestEnvironment } from './order-intake-test-plugins';

const BOOT_TIMEOUT_MS = 300_000;
const [BUSINESS, OTHER_BUSINESS] = ['1', '9'];
const STORE = '2';
const AT = '2026-12-20T10:00:00.000Z';
const STATUS_SINCE = '2026-12-22T10:00:00.000Z';
const [FROM, BEFORE] = ['2026-12-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z'];
const SQL = soldGoodsSql({ business: '$1', from: '$2', before: '$3' });
const DELIVERED = { status: 'Delivered', deliveredAt: AT } as const;
const RETURNED = { status: 'Returned', returnedAt: AT } as const;

interface Packed {
  readonly quantity: number;
  readonly share: number;
  readonly accepted?: number;
}

interface Line extends Omit<Packed, 'share'> {
  readonly total: number;
  readonly packed?: readonly Packed[];
}

interface Ending {
  readonly status: CodOrderState;
  readonly deliveredAt?: string;
  readonly returnedAt?: string;
  readonly lostAt?: string;
  readonly exchangeCredit?: number;
  readonly acceptedTotal?: number;
  readonly returnedCash?: number;
  readonly acceptanceId?: string;
  readonly keptEverything?: boolean;
}

interface SoldOrder extends Ending {
  readonly lines: readonly Line[];
  readonly delivery?: number;
  readonly discount?: number;
}

interface ProfitLine {
  readonly storeId: string;
  readonly codOrderId: string;
  readonly line: string;
  readonly day: string;
  readonly amount: string;
}

const totalOf = ({ lines, delivery = 500, discount = 0 }: SoldOrder): number =>
  lines.reduce((sum, { total }) => sum + total, delivery - discount);

function rowsOf(orders: readonly SoldOrder[], businessId: string = BUSINESS): GivenRows {
  const scope = { businessId, storeId: STORE };
  const numbered = orders.map((order, index) => ({ order, id: String(index + 1) }));
  const lines = numbered.flatMap(({ order, id }) =>
    order.lines.map((line, index) => ({ line, codOrderId: id, id: `${id}0${String(index + 1)}` })),
  );
  return {
    cod_order: numbered.map(({ order, id }) => ({
      ...{ ...order, ...scope, id, statusSince: STATUS_SINCE },
      ...{ discountTotal: order.discount ?? 0, total: totalOf(order) },
    })),
    cod_order_item: lines.map(({ line: { quantity, total, accepted }, codOrderId, id }) => ({
      ...{ ...scope, id, codOrderId, variantId: 7, productId: 3, quantity, totalPrice: total },
      acceptedQuantity: accepted ?? null,
    })),
    cod_order_item_component: lines.flatMap(({ line: { packed = [] }, id: itemId }) =>
      packed.map(({ quantity, share, accepted }, index) => ({
        ...{ ...scope, itemId, id: `${itemId}0${String(index + 1)}`, variantId: 20 + index, productId: 30 + index },
        ...{ quantity, shareTotal: share, acceptedQuantity: accepted ?? null },
      })),
    ),
  };
}

const sold = (ending: Ending, change: Partial<SoldOrder> = {}): SoldOrder => ({
  ...{ lines: [{ quantity: 3, total: 3_000 }], ...ending },
  ...change,
});
const acceptedFor = (acceptedTotal: number, change: Partial<SoldOrder> = {}): SoldOrder =>
  sold(
    { ...DELIVERED, acceptanceId: '5', acceptedTotal },
    { lines: [{ quantity: 3, total: 3_000, accepted: 2 }], ...change },
  );
const exchange = (exchangeCredit: number): SoldOrder =>
  sold({ ...DELIVERED, exchangeCredit }, { lines: [{ quantity: 1, total: 2_000 }] });
const PACK: Line = {
  ...{ quantity: 1, total: 2_400 },
  packed: [
    { quantity: 1, share: 1_600, accepted: 1 },
    { quantity: 1, share: 800, accepted: 0 },
  ],
};

describe('what buyers paid for goods and for delivery, as profit lines', () => {
  const { server, adminClient } = orderIntakeTestEnvironment(880, 'test-sold-goods-lines');
  let fixtures: TwoBusinesses;
  let kit: ReturnType<typeof projectionKit>;

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    fixtures = await createTwoBusinesses(adminClient);
    kit = projectionKit(server.app, 880_000);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  const linesIn = (rows: GivenRows, { business = BUSINESS, from = FROM, before = BEFORE } = {}) =>
    overRows(kit.sql)<ProfitLine>(SQL, [business, from, before], rows);
  const linesOf = async (...orders: readonly SoldOrder[]): Promise<[string, string, number][]> =>
    (await linesIn(rowsOf(orders))).map(({ line, day, amount }) => [line, day, Number(amount)]);

  const DAY = '2026-12-20';
  it.each<[string, SoldOrder, number, number]>([
    ['an ordinary order', sold(DELIVERED), 3_000, 500],
    ['an order with a discount', sold(DELIVERED, { discount: 300 }), 2_700, 500],
    ['an exchange whose credit covers it', exchange(3_000), 0, 0],
    ['an exchange with cash to collect', exchange(1_000), 1_000, 500],
    ['an exchange that collects less than its delivery', exchange(2_200), 0, 300],
    ['kept goods paid in full', acceptedFor(2_500), 2_000, 500],
    ['kept goods paid without the delivery', acceptedFor(2_000), 2_000, 0],
    ['kept goods hardly paid', acceptedFor(300), 300, 0],
    ['kept goods paid too much', acceptedFor(3_000), 2_500, 500],
    ['kept goods and nothing paid', acceptedFor(0), 0, 0],
    ['kept goods with a discount, paid short', acceptedFor(2_000, { discount: 300 }), 1_800, 200],
    ['a pack kept in part and paid short', acceptedFor(1_700, { lines: [PACK] }), 1_600, 100],
    ['an order kept whole, as staff said', sold({ ...DELIVERED, acceptanceId: '5', keptEverything: true }), 3_000, 500],
    ['a refused parcel with cash', sold({ ...RETURNED, acceptanceId: '5', returnedCash: 1_000 }), 0, 1_000],
    ['a refused parcel whose buyer paid nothing', sold({ ...RETURNED, acceptanceId: '5', returnedCash: 0 }), 0, 0],
    ['a refused parcel nobody asked about', sold(RETURNED), 0, 0],
    ['a delivered order that was cancelled', sold({ ...DELIVERED, status: 'Cancelled' }), 3_000, 500],
    ['an order whose delivery was corrected', sold({ status: 'Shipped' }), 0, 0],
    ['a lost parcel', sold({ status: 'Returned', lostAt: AT }), 0, 0],
  ])('of %s', async (_case, order, goods, delivery) => {
    expect(await linesOf(order)).toEqual([
      ...(goods === 0 ? [] : [['goods', DAY, goods]]),
      ...(delivery === 0 ? [] : [['delivery-charged', DAY, delivery]]),
    ]);
  });

  it('counts an order marked Delivered without a parcel on the day it was marked', async () => {
    expect(await linesOf(sold({ status: 'Delivered' }))).toEqual([
      ['goods', '2026-12-22', 3_000],
      ['delivery-charged', '2026-12-22', 500],
    ]);
  });

  it('counts a delivery of half past eleven at night in UTC once, on the next day of the business', async () => {
    const late = rowsOf([sold({ status: 'Delivered', deliveredAt: '2026-12-31T23:30:00.000Z' })]);
    const midnight = '2026-12-31T23:00:00.000Z';

    const december = await linesIn(late, { before: midnight });
    const january = await linesIn(late, { from: midnight, before: '2027-01-31T23:00:00.000Z' });

    expect(december).toEqual([]);
    expect(january.map(({ line, day }) => [line, day])).toEqual([
      ['goods', '2027-01-01'],
      ['delivery-charged', '2027-01-01'],
    ]);
  });

  it('is what the shared functions work out, over 500 orders', async () => {
    const upTo = sameNumbers(6_404);
    const aPack = (): Line => {
      const shares = [upTo(900), upTo(900)];
      const packed = shares.map((share) => ({ share, quantity: 1 + upTo(3) }));
      const isRefused = upTo(1) === 1;
      const accepted = packed.map((units) => ({ ...units, accepted: upTo(units.quantity) }));
      return { quantity: 1, total: (shares[0] ?? 0) + (shares[1] ?? 0), packed: isRefused ? accepted : packed };
    };
    const aLine = (): Line => {
      const quantity = 1 + upTo(4);
      return { quantity, total: upTo(5_000), ...(upTo(1) === 1 ? { accepted: upTo(quantity) } : {}) };
    };
    const orders = Array.from({ length: 500 }, (): SoldOrder => {
      const lines = Array.from({ length: 1 + upTo(2) }, () => (upTo(2) === 0 ? aPack() : aLine()));
      const worth = lines.reduce((sum, { total }) => sum + total, 0);
      const order = { lines, delivery: upTo(900), discount: Math.min(upTo(300), worth) };
      const paid = { acceptanceId: '5', acceptedTotal: upTo(totalOf({ ...order, ...DELIVERED })) };
      return {
        ...order,
        ...DELIVERED,
        ...(upTo(1) === 1 ? paid : {}),
        ...(upTo(3) === 0 ? { exchangeCredit: upTo(4_000) } : {}),
      };
    });

    const lines = await linesIn(rowsOf(orders));

    const amountOf = (id: number, line: string): number =>
      lines
        .filter((one) => one.codOrderId === String(id) && one.line === line)
        .reduce((sum, { amount }) => sum + Number(amount), 0);
    expect(
      orders.map((_order, index) => [amountOf(index + 1, 'goods'), amountOf(index + 1, 'delivery-charged')]),
    ).toEqual(
      orders.map((order) => {
        const split = splitInCode(order);
        return [split.goods, split.delivery];
      }),
    );
  });

  it('reads the stored orders of one business only, also where another has the same rows', async () => {
    const [ours, theirs] = [rowsOf([sold(DELIVERED)]), rowsOf([sold(DELIVERED)], OTHER_BUSINESS)];
    const both = Object.fromEntries(
      Object.entries(ours).map(([table, rows]) => [table, [...rows, ...(theirs[table] ?? [])]]),
    );
    const { a, b } = fixtures;
    const { id } = await kit.seedOrder(a, a.stores[0], { total: 9_900 });
    await kit.sql(`UPDATE cod_order SET status = 'Delivered', "deliveredAt" = $2 WHERE id = $1`, [id, AT]);
    const stored = (business: string) => kit.sql<ProfitLine>(SQL, [business, FROM, BEFORE]);

    expect(await linesIn(both)).toEqual(await linesIn(ours));
    expect(await stored(a.businessId)).toMatchObject([
      { storeId: a.stores[0].id, codOrderId: id, line: 'goods', day: DAY, amount: '9100' },
      { storeId: a.stores[0].id, codOrderId: id, line: 'delivery-charged', day: DAY, amount: '800' },
    ]);
    expect(await stored(b.businessId)).toEqual([]);
  });

  it('gives each unit its worth, and what is in a pack the product the pack was sold as', async () => {
    const lines = [PACK, { quantity: 3, total: 1_000, accepted: 2 }];

    const units = await overRows(kit.sql)(
      orderUnitsWorthSql({ business: '$1' }),
      [BUSINESS],
      rowsOf([sold(DELIVERED, { lines })]),
    );

    const ofOrder = { storeId: STORE, codOrderId: '1', productId: 3 };
    const inPack = { ...ofOrder, itemId: '101', orderedUnits: 1 };
    expect(units).toHaveLength(3);
    expect(units).toEqual(
      expect.arrayContaining([
        {
          ...inPack,
          componentId: '10101',
          variantId: 20,
          acceptedUnits: 1,
          orderedWorth: '1600',
          acceptedWorth: '1600',
        },
        { ...inPack, componentId: '10102', variantId: 21, acceptedUnits: 0, orderedWorth: '800', acceptedWorth: '0' },
        {
          ...{ ...ofOrder, itemId: '102', componentId: null, variantId: 7, orderedUnits: 3, acceptedUnits: 2 },
          ...{ orderedWorth: '1000', acceptedWorth: '666' },
        },
      ]),
    );
  });
});

function splitInCode(order: SoldOrder) {
  const { lines, delivery = 500, status, acceptedTotal = null, exchangeCredit = null, returnedCash = null } = order;
  const dateOf = (at: string | undefined): Date | null => (at === undefined ? null : new Date(at));
  const facts: CollectedCashFacts = {
    ...{ status, total: totalOf(order), acceptedTotal, exchangeCredit, returnedCash },
    ...{ deliveredAt: dateOf(order.deliveredAt), returnedAt: dateOf(order.returnedAt), lostAt: dateOf(order.lostAt) },
  };
  const units = orderUnitsOf(
    lines.map(({ quantity, total, accepted, packed = [] }, index) => ({
      ...{ id: String(index), productId: '3', variantId: '7', quantity, totalPrice: total },
      acceptedQuantity: accepted ?? null,
      components: packed.map(({ share, ...part }, at) => ({
        ...{ id: `${String(index)}-${String(at)}`, productId: '4', variantId: String(at), quantity: part.quantity },
        ...{ shareTotal: share, acceptedQuantity: part.accepted ?? null },
      })),
    })),
  );
  if (!reachedBuyer(facts)) return { goods: 0, delivery: collectedCashOf(facts) };
  const keptGoods = acceptedTotalOf({ total: facts.total, shippingPrice: delivery }, units) - delivery;
  return paidSplitOf(collectedCashOf(facts), delivery, exchangeCredit === null ? keptGoods : 0);
}
