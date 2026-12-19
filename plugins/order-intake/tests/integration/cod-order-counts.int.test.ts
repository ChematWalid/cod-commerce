import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import {
  ORDER_COUNT_CAP,
  ORDER_LIST_TAB_IDS,
  type OrderListTab,
  orderListQuerySchema,
  toBusinessId,
  toStoreId,
} from '@cod/shared';
import { type BusinessFixture, createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { RequestContextService } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CodOrderQueryService } from '../../application/cod-order-query.service';
import type { CodOrderTabCounts } from '../../domain/cod-order-counts';
import { type CodOrderListPage, CodOrderStoreRefusedError } from '../../domain/cod-order-list';
import type { CodOrderCaller } from '../../domain/cod-order-reach';
import { asOperationContext, type OperationContext } from '../../domain/ports/operation-context.port';
import { CodOrderCountsReader } from '../../infrastructure/cod-order-counts.reader';
import { PgOrderCounter } from '../../infrastructure/pg-order-counter';
import { TenancyStoreChannels } from '../../infrastructure/tenancy-store-channels.adapter';
import { AGENT_X, filterSeedsOf, plantFilterSeed } from './cod-orders-filter-kit';
import { sqlOf } from './order-mechanics-kit';
import { orderIntakeTestEnvironment } from './order-intake-test-plugins';

const BOOT_TIMEOUT_MS = 300_000;
const SNOWFLAKE_WORKER_ID = 958;
const SEEDS_A = 120;
const SEEDS_B = 24;
const NOW = new Date('2026-11-21T08:30:00.000Z');
const WHOLE_PAGE = 100;
/** An assignee of none of the 120 seeds, given more rows than the cap counts. */
const AGENT_BUSY = '900009';

/** The `order_counter` rows the seeds imply, as intake's upserts would have left them (test SQL, outside the gate). */
const COUNTER_FROM_ROWS_SQL = `INSERT INTO order_counter ("id", "businessId", "storeId", "status", "count")
  SELECT 960000 + row_number() OVER (), "businessId", "storeId", status, count(*)
  FROM cod_order GROUP BY "businessId", "storeId", status`;

/** `ORDER_COUNT_CAP + 1` Pending rows assigned to {@link AGENT_BUSY}, copied from one seed's columns. */
const BUSY_ROWS_SQL = `INSERT INTO cod_order ("id", "businessId", "storeId", "orderId", "orderNumber", "status",
    "assigneeId", "wilayaCode", "communeOns", "deliveryType", "phoneE164", "customerName", "itemCount", "total",
    "discountTotal", "hasDiscount", "offerIds", "source", "channel", "signals", "lastStatusAt", "createdAt",
    "statusSince", "searchText", "quoteHash", "buyerOrdersBefore", "appliedOffers")
  SELECT 70000 + n, "businessId", "storeId", 70000 + n, '#7' || lpad(n::text, 7, '0'), 'Pending', $2,
    "wilayaCode", "communeOns", "deliveryType", "phoneE164", "customerName", "itemCount", "total",
    "discountTotal", "hasDiscount", "offerIds", "source", "channel", "signals", "lastStatusAt", "createdAt",
    "statusSince", "searchText", lpad((70000 + n)::text, 64, '0'), 0, "appliedOffers"
  FROM cod_order, generate_series(1, $3) AS n WHERE id = $1`;

/** The tab counts of `cod_order` (P4.S2 Task 4, D4213): read from `order_counter`, bounded for assigned-only stores. */
describe('the order tab counts', () => {
  const { server, adminClient } = orderIntakeTestEnvironment(SNOWFLAKE_WORKER_ID, 'test-cod-order-counts', {
    plugins: [RbacPlugin],
    partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
  });
  let fixtures: TwoBusinesses;
  let ctx: OperationContext;

  /** `orders.view` on every store of `business`, `orders.view-all` on the first `allOn` of them. */
  async function callerOf(
    business: BusinessFixture,
    allOn: number = business.stores.length,
    administratorId = AGENT_X,
  ): Promise<CodOrderCaller> {
    const stores = await server.app.get(TenancyStoreChannels).storeChannelsOf(ctx, business.businessId);
    const viewAll = business.stores.slice(0, allOn).map((own) => stores.find((s) => s.storeId === own.id)?.channelId);
    return {
      businessId: business.businessId,
      reachableStoreIds: stores.map((store) => store.storeId),
      viewChannelIds: stores.map((store) => store.channelId),
      viewAllChannelIds: viewAll.filter((id): id is string => id !== undefined),
      administratorId,
    };
  }

  const countsOf = (caller: CodOrderCaller, query: object = {}): Promise<CodOrderTabCounts> =>
    server.app.get(CodOrderCountsReader).counts(ctx, { caller, query: orderListQuerySchema.parse(query) });

  /** How many rows the tab lists, walking every page. */
  async function listedIn(caller: CodOrderCaller, tab: OrderListTab, query: object = {}): Promise<number> {
    const list = server.app.get(CodOrderQueryService);
    let total = 0;
    let after: string | null = null;
    do {
      const parsed = orderListQuerySchema.parse({ ...query, tab, limit: WHOLE_PAGE, ...(after ? { after } : {}) });
      const page: CodOrderListPage = await list.page(ctx, { caller, query: parsed, now: NOW });
      total += page.items.length;
      after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
    } while (after !== null);
    return total;
  }

  /** The counts the list's own rows give, uncapped. */
  async function listedCounts(caller: CodOrderCaller, query: object = {}): Promise<CodOrderTabCounts> {
    const entries = [];
    for (const tab of ORDER_LIST_TAB_IDS)
      entries.push([tab, { count: await listedIn(caller, tab, query), capped: false }]);
    return Object.fromEntries(entries) as CodOrderTabCounts;
  }

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    fixtures = await createTwoBusinesses(adminClient);
    ctx = asOperationContext(await server.app.get(RequestContextService).create({ apiType: 'admin' }));
    const seeds = [...filterSeedsOf(fixtures.a, 40_001, SEEDS_A), ...filterSeedsOf(fixtures.b, 50_001, SEEDS_B)];
    for (const seed of seeds) await plantFilterSeed(server.app, seed);
    await sqlOf(server.app)(COUNTER_FROM_ROWS_SQL);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  it('gives a view-all caller each tab as many orders as the tab lists', async () => {
    // Arrange
    const owner = await callerOf(fixtures.a);

    // Act
    const counts = await countsOf(owner);

    // Assert
    expect(counts).toEqual(await listedCounts(owner));
    expect(counts.all.count).toBe(SEEDS_A);
  });

  it('leaves the excluded statuses out of every tab, all included', async () => {
    // Arrange
    const owner = await callerOf(fixtures.a);
    const query = { excludedStatuses: ['canceled', 'pending'] };

    // Act
    const counts = await countsOf(owner, query);

    // Assert
    expect(counts).toEqual(await listedCounts(owner, query));
    expect(counts['to-confirm'].count).toBe(0);
    expect(counts.all.count).toBeLessThan(SEEDS_A);
  });

  it('counts only the assigned rows where the caller lacks view-all, and both kinds of store together', async () => {
    // Arrange
    const agent = await callerOf(fixtures.a, 0);
    const mixed = await callerOf(fixtures.a, 1);

    // Act
    const agentCounts = await countsOf(agent);
    const mixedCounts = await countsOf(mixed);

    // Assert
    expect(agentCounts).toEqual(await listedCounts(agent));
    expect(agentCounts.all.count).toBeGreaterThan(0);
    expect(agentCounts.all.count).toBeLessThan(SEEDS_A);
    expect(mixedCounts).toEqual(await listedCounts(mixed));
    expect(mixedCounts.all.count).toBeGreaterThan(agentCounts.all.count);
  });

  it('narrows to the named stores', async () => {
    // Arrange
    const owner = await callerOf(fixtures.a);
    const query = { storeIds: [fixtures.a.stores[0].id] };

    // Act
    const counts = await countsOf(owner, query);

    // Assert
    expect(counts).toEqual(await listedCounts(owner, query));
    expect(counts.all.count).toBeLessThan(SEEDS_A);
  });

  it("never counts another business's orders and refuses its store", async () => {
    // Arrange
    const ownerB = await callerOf(fixtures.b);
    const ownerA = await callerOf(fixtures.a);

    // Act
    const countsB = await countsOf(ownerB);

    // Assert
    expect(countsB).toEqual(await listedCounts(ownerB));
    expect(countsB.all.count).toBe(SEEDS_B);
    await expect(countsOf(ownerA, { storeIds: [fixtures.b.stores[0].id] })).rejects.toBeInstanceOf(
      CodOrderStoreRefusedError,
    );
  });

  it('follows a status move through the counter, not the rows', async () => {
    // Arrange
    const owner = await callerOf(fixtures.a);
    const before = await countsOf(owner);
    const scope = { businessId: toBusinessId(fixtures.a.businessId), storeId: toStoreId(fixtures.a.stores[0].id) };

    // Act
    await server.app.get(PgOrderCounter).move(ctx, scope, 'Pending', 'Confirmed');
    const after = await countsOf(owner);

    // Assert
    expect(after['to-confirm'].count).toBe(before['to-confirm'].count - 1);
    expect(after.ready.count).toBe(before.ready.count + 1);
    expect(after.all.count).toBe(before.all.count);
    await server.app.get(PgOrderCounter).move(ctx, scope, 'Confirmed', 'Pending');
  });

  it('stops an assigned-only count at the cap and says so', async () => {
    // Arrange
    const [seed] = filterSeedsOf(fixtures.a, 40_001, 1);
    await sqlOf(server.app)(BUSY_ROWS_SQL, [seed?.id, AGENT_BUSY, ORDER_COUNT_CAP + 1]);
    const busy = await callerOf(fixtures.a, 0, AGENT_BUSY);

    // Act
    const counts = await countsOf(busy);

    // Assert
    expect(counts.all).toEqual({ count: ORDER_COUNT_CAP, capped: true });
    expect(counts['to-confirm']).toEqual({ count: ORDER_COUNT_CAP, capped: true });
    expect(counts.ready).toEqual({ count: 0, capped: false });
  });
});
