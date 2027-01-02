import {
  asOperationContext,
  OFFER_PERFORMANCE_SOURCE_REGISTRAR,
  type OfferPerformanceRegistrar,
  OfferStatsService,
} from '@cod/plugin-offers';
import { TenantRepositoryFactory } from '@cod/plugin-tenancy';
import { INT_COLUMN_MAX, toBusinessId, toStoreId } from '@cod/shared';
import {
  type BusinessFixture,
  createTwoBusinesses,
  PLUGIN_TEST_INITIAL_DATA,
  type StoreFixture,
  type TwoBusinesses,
} from '@cod/testing';
import { TransactionalConnection } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CodOrderEntity } from '../../infrastructure/cod-order.entity';
import { offerFiguresQuery } from '../../infrastructure/offer-figures.sql';
import { projectionKit } from './cod-order-projection-kit';
import { orderIntakeTestEnvironment } from './order-intake-test-plugins';
import { storeContext } from './order-mechanics-kit';

const BOOT_TIMEOUT_MS = 300_000;
const DELIVERED = `"status" = 'Delivered', "deliveredAt" = now()`;
const ACCEPTANCE = `"acceptanceId" = 77, "acceptanceVersion" = 77`;
const NOTHING = { orders: 0, deliveredRevenue: 0, discountGiven: 0 };
let lastOfferId = 7_300_000_000_000_000_000n;
const anOfferId = (): string => String((lastOfferId += 1n));

interface Used {
  readonly offerId: string;
  readonly amount: number;
  readonly code?: string;
}

describe('what the offers of a store brought, read from its orders', () => {
  const { server, adminClient } = orderIntakeTestEnvironment(858, 'test-offer-figures');
  let fixtures: TwoBusinesses;
  let kit: ReturnType<typeof projectionKit>;

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    fixtures = await createTwoBusinesses(adminClient);
    kit = projectionKit(server.app, 858_000);
    await kit.sql(`CREATE INDEX cod_order_list_applied_offers ON cod_order USING gin ("appliedOffers" jsonb_path_ops)`);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  const ownStore = () => ({ business: fixtures.a, store: fixtures.a.stores[0] });

  const anOrder = async (
    total: number,
    used: readonly Used[],
    columns = `"status" = 'Pending'`,
    { business, store }: { business: BusinessFixture; store: StoreFixture } = ownStore(),
  ): Promise<void> => {
    const { id } = await kit.seedOrder(business, store, { total });
    await kit.sql(`UPDATE cod_order SET "appliedOffers" = $2, ${columns} WHERE id = $1`, [id, JSON.stringify(used)]);
  };

  const figuresOf = async (...offerIds: string[]) => {
    const { business, store } = ownStore();
    const scope = { businessId: toBusinessId(business.businessId), storeId: toStoreId(store.id) };
    const ctx = asOperationContext(await storeContext(server.app, store, 'admin'));
    const figures = await server.app.get(OfferStatsService).performanceOf(ctx, scope, offerIds);
    return offerIds.map((offerId) => figures.get(offerId));
  };

  it.each([
    ['a placed order brings no cash yet', 2_500, `"status" = 'Pending'`, { orders: 1, cash: 0 }],
    ['a delivered order brings its total', 2_500, DELIVERED, { orders: 1, cash: 2_500 }],
    [
      'an exchange brings what its credit left to pay',
      2_500,
      `${DELIVERED}, "exchangeCredit" = 1000`,
      { orders: 1, cash: 1_500 },
    ],
    [
      'a partly accepted order brings what was paid',
      2_500,
      `${DELIVERED}, ${ACCEPTANCE}, "acceptedTotal" = 900`,
      { orders: 1, cash: 900 },
    ],
    [
      'an order that came back unpaid brings nothing',
      2_500,
      `"status" = 'Returned', "returnedAt" = now()`,
      { orders: 1, cash: 0 },
    ],
  ])('%s', async (_what, total, columns, { orders, cash }) => {
    const offerId = anOfferId();
    await anOrder(total, [{ offerId, amount: 300 }], columns);

    expect(await figuresOf(offerId)).toEqual([{ orders, deliveredRevenue: cash, discountGiven: 300 }]);
  });

  it('a cancelled order counts for nothing, and an offer no order holds answers zeros', async () => {
    const [cancelled, unused] = [anOfferId(), anOfferId()];
    await anOrder(2_500, [{ offerId: cancelled, amount: 300 }], `"status" = 'Cancelled'`);

    expect(await figuresOf(cancelled, unused)).toEqual([NOTHING, NOTHING]);
    expect(await figuresOf()).toEqual([]);
  });

  it('an order with two offers counts once for each, with what each of them took off', async () => {
    const [line, code] = [anOfferId(), anOfferId()];
    const both = [
      { offerId: line, amount: 400 },
      { offerId: code, amount: 500, code: 'EID' },
    ];
    await anOrder(5_000, both, DELIVERED);
    await anOrder(1_000, [{ offerId: line, amount: 100 }]);

    expect(await figuresOf(line, code)).toEqual([
      { orders: 2, deliveredRevenue: 5_000, discountGiven: 500 },
      { orders: 1, deliveredRevenue: 5_000, discountGiven: 500 },
    ]);
    expect(await figuresOf(code, code)).toMatchObject([{ orders: 1 }, { orders: 1 }]);
  });

  it('orders of another store or another business never count', async () => {
    const offerId = anOfferId();
    const { a, b } = fixtures;
    await anOrder(2_500, [{ offerId, amount: 300 }], DELIVERED, { business: a, store: a.stores[1] });
    await anOrder(2_500, [{ offerId, amount: 300 }], DELIVERED, { business: b, store: b.stores[0] });

    expect(await figuresOf(offerId)).toEqual([NOTHING]);
  });

  it('sums past the largest amount one order can hold', async () => {
    const offerId = anOfferId();
    for (const amount of [INT_COLUMN_MAX, INT_COLUMN_MAX]) await anOrder(amount, [{ offerId, amount }], DELIVERED);

    const sum = 2 * INT_COLUMN_MAX;
    expect(await figuresOf(offerId)).toEqual([{ orders: 2, deliveredRevenue: sum, discountGiven: sum }]);
  });

  it('finds the orders of an offer through the index on their offers', async () => {
    const { business, store } = ownStore();
    const seeded = await kit.seedOrder(business, store);
    const orders = server.app.get(TenantRepositoryFactory).for(CodOrderEntity);
    const asked = { storeId: store.id, offerIds: [anOfferId()] };
    const [statement, parameters] = offerFiguresQuery(
      await kit.scopeOf(business),
      orders,
      asked,
    ).getQueryAndParameters();
    const runner = server.app.get(TransactionalConnection).rawConnection.createQueryRunner();
    await runner.startTransaction();
    let plan: string;
    try {
      await runner.query(
        `INSERT INTO cod_order SELECT copy.* FROM cod_order seeded CROSS JOIN generate_series(1, 20000) n
         CROSS JOIN LATERAL jsonb_populate_record(seeded, jsonb_build_object('id', 859000000 + n,
           'orderId', 859000000 + n, 'appliedOffers',
           jsonb_build_array(jsonb_build_object('offerId', n::text, 'amount', 1)))) copy
         WHERE seeded.id = $1`,
        [seeded.id],
      );
      await runner.query('ANALYZE cod_order');
      plan = JSON.stringify(await runner.query(`EXPLAIN ${statement}`, parameters), null, 1);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }

    expect(plan).toContain('cod_order_list_applied_offers');
  });

  it('is the only source the offers take', () => {
    const registrar = server.app.get<symbol, OfferPerformanceRegistrar>(OFFER_PERFORMANCE_SOURCE_REGISTRAR);

    expect(() => {
      registrar.register({ performanceOf: () => Promise.resolve(new Map()) });
    }).toThrow(/already registered/);
  });
});
