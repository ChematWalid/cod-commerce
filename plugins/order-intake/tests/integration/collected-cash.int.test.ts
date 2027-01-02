import {
  COD_ORDER_STATES,
  type CodOrderState,
  type CollectedCashFacts,
  collectedAtSql,
  collectedCashOf,
  collectedCashSql,
  creditSplitSql,
  goodsPaidOf,
  goodsPlaceOf,
  goodsPlaceSql,
  orderListQuerySchema,
  paidSplitOf,
  paidSplitSql,
  reachedBuyer,
  reachedBuyerSql,
} from '@cod/shared';
import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { RequestContextService } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CodOrderQueryService } from '../../application/cod-order-query.service';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import { TenancyStoreChannels } from '../../infrastructure/tenancy-store-channels.adapter';
import { projectionKit } from './cod-order-projection-kit';
import { orderIntakeTestEnvironment } from './order-intake-test-plugins';

const BOOT_TIMEOUT_MS = 300_000;
const AT = new Date('2026-12-20T10:00:00.000Z');
const STATUS_SINCE = new Date('2026-12-21T10:00:00.000Z');
const NEVER = { deliveredAt: null, returnedAt: null, lostAt: null } as const;
const PLAIN = { exchangeCredit: null, acceptedTotal: null, returnedCash: null } as const;
const DELIVERY = 500;
const DISCOUNT = 300;
const FIRST_LINE = 700;
const NOT_ITS_OWN = 9_999;
const [BUSINESS, OTHER_BUSINESS] = [1, 9];
const [STORE, OTHER_STORE] = [2, 8];

interface Row extends CollectedCashFacts {
  readonly keptGoods: number;
}

const rowOf = (status: CodOrderState, facts: Partial<Row> = {}): Row => ({
  ...{ status, ...NEVER, ...PLAIN, total: 2_500, keptGoods: 2_000, ...facts },
});

const TIMES = [null, AT];
const EVERY_ROW: readonly Row[] = COD_ORDER_STATES.flatMap((status) =>
  TIMES.flatMap((deliveredAt) =>
    TIMES.flatMap((returnedAt) =>
      TIMES.flatMap((lostAt) =>
        [null, 0, 1_000, 3_000].flatMap((exchangeCredit) =>
          [null, 0, 300, 2_000].flatMap((acceptedTotal) =>
            [null, 1_000].map((returnedCash) =>
              rowOf(status, { deliveredAt, returnedAt, lostAt, exchangeCredit, acceptedTotal, returnedCash }),
            ),
          ),
        ),
      ),
    ),
  ),
);

const amountSql = (amount: number | null): string => `${String(amount)}::int`;
const timeSql = (at: Date | null): string => (at === null ? 'NULL::timestamptz' : `'${at.toISOString()}'::timestamptz`);

const literalOf = (row: Row, index: number): string =>
  `(${[
    ...[`${String(index)}::bigint`, `${String(BUSINESS)}::bigint`, `${String(STORE)}::bigint`, `'${row.status}'::text`],
    ...[row.deliveredAt, row.returnedAt, row.lostAt, STATUS_SINCE].map(timeSql),
    ...[row.total, row.exchangeCredit, row.acceptedTotal, row.returnedCash, row.keptGoods].map(amountSql),
    amountSql(DISCOUNT),
  ].join(', ')})`;

const literalRowsSql = (rows: readonly Row[]): string =>
  `WITH o ("id", "businessId", "storeId", "status", "deliveredAt", "returnedAt", "lostAt", "statusSince", "total",
      "exchangeCredit", "acceptedTotal", "returnedCash", "keptGoods", "discountTotal")
      AS (VALUES ${rows.map(literalOf).join(', ')}),
    "cod_order_item" AS (
      SELECT o."id" AS "codOrderId", line.* FROM o CROSS JOIN LATERAL (VALUES
        (o."businessId", o."storeId", ${String(FIRST_LINE)}),
        (o."businessId", o."storeId", o."total" + o."discountTotal" - ${String(DELIVERY + FIRST_LINE)}),
        (${String(OTHER_BUSINESS)}::bigint, o."storeId", ${String(NOT_ITS_OWN)}),
        (o."businessId", ${String(OTHER_STORE)}::bigint, ${String(NOT_ITS_OWN)})
      ) line ("businessId", "storeId", "totalPrice"))`;

const splitOf = (row: Row) =>
  reachedBuyer(row)
    ? paidSplitOf(collectedCashOf(row), DELIVERY, row.exchangeCredit === null ? row.keptGoods : 0)
    : { goods: 0, delivery: collectedCashOf(row) };

describe('the cash collected on an order, in SQL (D6301)', () => {
  const { server, adminClient } = orderIntakeTestEnvironment(933, 'test-collected-cash');
  let fixtures: TwoBusinesses;
  let kit: ReturnType<typeof projectionKit>;

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    fixtures = await createTwoBusinesses(adminClient);
    kit = projectionKit(server.app, 933_000);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  const literalRowsInSql = (rows: readonly Row[]) => {
    const { goods, delivery } = paidSplitSql('o', 'o."keptGoods"');
    return kit.sql<{ place: string; reached: boolean; cash: number; goods: number; delivery: number; at: Date }>(
      `${literalRowsSql(rows)} SELECT ${goodsPlaceSql('o')} AS place, ${reachedBuyerSql('o')} AS reached, (${collectedCashSql('o')})::int AS cash,
         (${goods})::int AS goods, (${delivery})::int AS delivery, ${collectedAtSql('o')} AS at FROM o ORDER BY o."id"`,
    );
  };

  it('is what the shared functions work out, in every state', async () => {
    // Act
    const answers = await literalRowsInSql(EVERY_ROW);

    // Assert
    expect(
      answers.map(({ place, reached, cash, goods, delivery }) => ({ place, reached, cash, goods, delivery })),
    ).toEqual(
      EVERY_ROW.map((row) => ({
        ...{ place: goodsPlaceOf(row), reached: reachedBuyer(row), cash: collectedCashOf(row) },
        ...splitOf(row),
      })),
    );
    expect(answers.filter(({ cash, goods, delivery }) => goods + delivery !== cash)).toEqual([]);
  });

  it('with the credit an exchange used is what its buyer paid for the goods, in every state', async () => {
    const exchanges = EVERY_ROW.filter((row) => reachedBuyer(row) && row.exchangeCredit !== null);
    const [cash, credit] = [paidSplitSql('o', '0'), creditSplitSql('o')];

    const split = await kit.sql<{ goods: number; credit: number }>(
      `${literalRowsSql(exchanges)} SELECT (${cash.goods} + ${credit.goods})::int AS goods,
         (${credit.goods} + ${credit.delivery})::int AS credit FROM o ORDER BY o."id"`,
    );

    expect(split).toEqual(
      exchanges.map((row) => ({
        goods: goodsPaidOf({ ...row, shippingPrice: DELIVERY, isCreditPaid: true }),
        credit: Math.min(row.exchangeCredit ?? 0, row.acceptedTotal ?? row.total),
      })),
    );
  });

  it.each<[string, Row, object]>([
    [
      'an exchange that collects 0',
      rowOf('Delivered', { deliveredAt: AT, exchangeCredit: 3_000 }),
      { reached: true, goods: 0, delivery: 0 },
    ],
    [
      'an exchange that collects its delivery and some goods',
      rowOf('Delivered', { deliveredAt: AT, exchangeCredit: 1_000 }),
      { reached: true, goods: 1_000, delivery: 500 },
    ],
    [
      'a parcel refused by a buyer who paid',
      rowOf('Returned', { returnedAt: AT, returnedCash: 1_000 }),
      { reached: false, goods: 0, delivery: 1_000, at: AT },
    ],
    ['a delivered parcel', rowOf('Delivered', { deliveredAt: AT }), { goods: 2_000, delivery: 500, at: AT }],
    ['an order marked Delivered', rowOf('Delivered'), { goods: 2_000, delivery: 500, at: STATUS_SINCE }],
  ])('splits the cash of %s and dates it', async (_case, row, expected) => {
    expect(await literalRowsInSql([row])).toEqual([expect.objectContaining(expected)]);
  });

  it.each([
    ['cod_order', 'CHK_cod_order_accepted_total', '"acceptanceId" = 1, "acceptanceVersion" = 1, "acceptedTotal" = -1'],
    [
      'cod_order',
      'CHK_cod_order_accepted_total',
      '"acceptanceId" = 1, "acceptanceVersion" = 1, "acceptedTotal" = "total" + 1',
    ],
    ['cod_order', 'CHK_cod_order_returned_cash', '"acceptanceId" = 1, "acceptanceVersion" = 1, "returnedCash" = -1'],
    [
      'cod_order',
      'CHK_cod_order_returned_cash',
      '"acceptanceId" = 1, "acceptanceVersion" = 1, "returnedCash" = "total" + 1',
    ],
    ['cod_order_item', 'CHK_cod_order_item_accepted', '"acceptedQuantity" = -1'],
    ['cod_order_item', 'CHK_cod_order_item_accepted', '"acceptedQuantity" = "quantity" + 1'],
  ])('refuses in %s, by %s, a row with %s', async (table, check, change) => {
    // Arrange
    const { a } = fixtures;
    const isAccepted = check !== 'CHK_cod_order_returned_cash';
    const { id } = await kit.seedOrder(a, a.stores[0], { status: isAccepted ? 'Delivered' : 'Returned' });
    const ending = isAccepted ? 'deliveredAt' : 'returnedAt';
    await kit.sql(`UPDATE cod_order SET "${ending}" = now() WHERE id = $1`, [id]);
    const key = table === 'cod_order' ? 'id' : '"codOrderId"';

    // Act
    const written = kit.sql(`UPDATE ${table} SET ${change} WHERE ${key} = $1`, [id]);

    // Assert
    await expect(written).rejects.toThrow(check);
  });

  it('awaits the payout of every order whose parcel ended with cash, and shows that cash (D6300)', async () => {
    // Arrange
    const { a } = fixtures;
    const delivered = `status = 'Delivered', "deliveredAt" = now()`;
    const returned = `status = 'Returned', "returnedAt" = now()`;
    const cases: readonly (readonly [ending: string, collect: number, payoutState: string | null])[] = [
      [delivered, 3_500, 'awaiting'],
      [`${delivered}, "exchangeCredit" = 500`, 3_000, 'awaiting'],
      [`${delivered}, "exchangeCredit" = 3500`, 0, null],
      [`${delivered}, "exchangeCredit" = 4000`, 0, null],
      [`${delivered}, "acceptanceId" = 1, "acceptanceVersion" = 1, "acceptedTotal" = 2500`, 2_500, 'awaiting'],
      [`${delivered}, "acceptanceId" = 1, "acceptanceVersion" = 1, "acceptedTotal" = 0`, 0, null],
      [`${delivered}, "returnedAt" = now()`, 3_500, 'awaiting'],
      [`status = 'Cancelled', "deliveredAt" = now()`, 3_500, 'awaiting'],
      [`${delivered}, "payoutState" = 'paid'`, 3_500, 'paid'],
      [returned, 0, null],
      [`${returned}, "acceptanceId" = 1, "acceptanceVersion" = 1, "returnedCash" = 500`, 500, 'awaiting'],
      [`${returned}, "acceptanceId" = 1, "acceptanceVersion" = 1, "returnedCash" = 0`, 0, null],
      [`status = 'Returned', "lostAt" = now()`, 0, null],
      [`status = 'Shipped'`, 3_500, null],
    ];
    const seeded: string[] = [];
    for (const [ending] of cases) {
      const { id } = await kit.seedOrder(a, a.stores[0], { total: 3_500 });
      await kit.sql(
        `UPDATE cod_order SET "dispatchedAt" = $2, "trackingStatus" = 'in-transit', ${ending} WHERE id = $1`,
        [id, AT],
      );
      seeded.push(id);
    }

    // Act
    const all = await trackedCashOf(seeded);
    const awaiting = await trackedCashOf(seeded, 'awaiting');

    // Assert
    expect(seeded.map((id) => all.get(id))).toEqual(
      cases.map(([, collect, payoutState]) => ({ collect, payoutState })),
    );
    expect([...awaiting.keys()].sort()).toEqual(seeded.filter((_id, index) => cases[index]?.[2] === 'awaiting').sort());
  });

  const trackedCashOf = async (ids: readonly string[], payout?: 'awaiting') => {
    const { a } = fixtures;
    const ctx = asOperationContext(await server.app.get(RequestContextService).create({ apiType: 'admin' }));
    const stores = await server.app.get(TenancyStoreChannels).storeChannelsOf(ctx, a.businessId);
    const channels = stores.map((store) => store.channelId);
    const page = await server.app.get(CodOrderQueryService).page(ctx, {
      caller: {
        businessId: a.businessId,
        reachableStoreIds: stores.map((store) => store.storeId),
        viewChannelIds: channels,
        viewAllChannelIds: channels,
      },
      query: orderListQuerySchema.parse({ limit: 100 }),
      now: AT,
      tracking: { statusSets: [], ...(payout === undefined ? {} : { payout }) },
    });
    const shown = page.items.filter(({ id }) => ids.includes(id));
    return new Map(shown.map(({ id, collect, tracking }) => [id, { collect, payoutState: tracking?.payoutState }]));
  };
});
