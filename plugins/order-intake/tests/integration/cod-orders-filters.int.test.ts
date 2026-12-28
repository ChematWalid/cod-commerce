import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { RequestTenantScope, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import { orderListQuerySchema, toBusinessId } from '@cod/shared';
import { type BusinessFixture, createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CodOrderQueryService } from '../../application/cod-order-query.service';
import { type CodOrderListPage, CodOrderStoreRefusedError } from '../../domain/cod-order-list';
import type { CodOrderCaller } from '../../domain/cod-order-reach';
import { asOperationContext, type OperationContext } from '../../domain/ports/operation-context.port';
import { LIST_ALIAS, listFilterWhere } from '../../infrastructure/cod-order-list.filters';
import { CodOrderEntity } from '../../infrastructure/cod-order.entity';
import { toRequestContext } from '../../infrastructure/request-context';
import { TenancyStoreChannels } from '../../infrastructure/tenancy-store-channels.adapter';
import {
  AGENT_X,
  CUSTOM_STATUS,
  type FilterSeed,
  filterSeedsOf,
  holdsPackedGoods,
  listOrderOf,
  OFFER,
  PACKED_PRODUCT,
  PACKED_VARIANT,
  packEveryLine,
  plantFilterSeed,
  PRODUCTS,
  VARIANTS,
} from './cod-orders-filter-kit';
import { orderIntakeTestEnvironment } from './order-intake-test-plugins';

const BOOT_TIMEOUT_MS = 300_000;
const SNOWFLAKE_WORKER_ID = 954;
const SEEDS_A = 120;
const SEEDS_B = 24;
/** A day after the seeds' 30th minute: the 24 h preset keeps the newer half. */
const NOW = new Date('2026-11-21T08:30:00.000Z');
const PAGE = 7;
const WHOLE_PAGE = 100;

/** The filtered merchant list on `cod_order` (P4.S2 Task 2, D4201, D4213): service level, real SQL. */
describe('the filtered order list', () => {
  const { server, adminClient } = orderIntakeTestEnvironment(SNOWFLAKE_WORKER_ID, 'test-cod-orders-filters', {
    plugins: [RbacPlugin],
    partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
  });
  let fixtures: TwoBusinesses;
  let ctx: OperationContext;
  let seedsA: FilterSeed[];
  let seedsB: FilterSeed[];

  /** A caller with `orders.view` on every store of `business`, and `orders.view-all` on `allOn` of its stores. */
  async function callerOf(business: BusinessFixture, allOn: number = business.stores.length): Promise<CodOrderCaller> {
    const stores = await server.app.get(TenancyStoreChannels).storeChannelsOf(ctx, business.businessId);
    const channels = stores.map((store) => store.channelId);
    const viewAll = business.stores.slice(0, allOn).map((own) => stores.find((s) => s.storeId === own.id)?.channelId);
    return {
      businessId: business.businessId,
      reachableStoreIds: stores.map((store) => store.storeId),
      viewChannelIds: channels,
      viewAllChannelIds: viewAll.filter((id): id is string => id !== undefined),
      administratorId: AGENT_X,
    };
  }

  const pageOf = (caller: CodOrderCaller, query: object): Promise<CodOrderListPage> =>
    server.app.get(CodOrderQueryService).page(ctx, { caller, query: orderListQuerySchema.parse(query), now: NOW });

  /** Every id the query lists, walking `after` pages to the end. */
  async function idsOf(caller: CodOrderCaller, query: object, limit = WHOLE_PAGE): Promise<string[]> {
    const ids: string[] = [];
    let after: string | null = null;
    do {
      const page: CodOrderListPage = await pageOf(caller, { ...query, limit, ...(after ? { after } : {}) });
      ids.push(...page.items.map((item) => item.id));
      after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
    } while (after !== null);
    return ids;
  }

  const expected = (keep: (seed: FilterSeed) => boolean): string[] => listOrderOf(seedsA.filter(keep));

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    fixtures = await createTwoBusinesses(adminClient);
    ctx = asOperationContext(await server.app.get(RequestContextService).create({ apiType: 'admin' }));
    seedsA = filterSeedsOf(fixtures.a, 20_001, SEEDS_A);
    // B's rows repeat A's columns, so any filter leak would show.
    seedsB = filterSeedsOf(fixtures.b, 30_001, SEEDS_B);
    for (const seed of [...seedsA, ...seedsB]) await plantFilterSeed(server.app, seed);
    await packEveryLine(server.app);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  it('walks forward with after and back with before, newest first, ties broken by id', async () => {
    // Arrange
    const owner = await callerOf(fixtures.a);
    const forward: CodOrderListPage[] = [await pageOf(owner, { limit: PAGE })];
    while (forward.at(-1)?.pageInfo.hasNextPage) {
      forward.push(await pageOf(owner, { limit: PAGE, after: forward.at(-1)?.pageInfo.endCursor }));
    }

    // Act
    const backward: CodOrderListPage[] = [];
    let start = forward.at(-1)?.pageInfo.startCursor;
    let hasPrevious = forward.at(-1)?.pageInfo.hasPreviousPage ?? false;
    while (hasPrevious) {
      const page = await pageOf(owner, { limit: PAGE, before: start });
      backward.unshift(page);
      start = page.pageInfo.startCursor;
      hasPrevious = page.pageInfo.hasPreviousPage;
    }

    // Assert
    const all = listOrderOf(seedsA);
    const ids = (pages: CodOrderListPage[]) => pages.flatMap((page) => page.items.map((item) => item.id));
    expect(ids(forward)).toEqual(all);
    expect(ids(backward)).toEqual(ids(forward.slice(0, -1)));
    expect(backward.map((page) => page.items.length)).toEqual(forward.slice(0, -1).map(() => PAGE));
    expect(forward[0]?.pageInfo.hasPreviousPage).toBe(false);
    expect(forward.slice(1).every((page) => page.pageInfo.hasPreviousPage)).toBe(true);
    expect(backward.every((page) => page.pageInfo.hasNextPage)).toBe(true);
  });

  it.each<[string, object, (seed: FilterSeed) => boolean]>([
    ['a tab', { tab: 'to-confirm' }, (s) => s.status === 'Pending'],
    ['API statuses, partial states included', { statuses: 'dispatched' }, (s) => s.status.endsWith('Shipped')],
    ['excluded statuses', { tab: 'all', excludedStatuses: 'canceled' }, (s) => s.status !== 'Cancelled'],
    ['a date preset', { datePreset: '24h' }, (s) => s.createdAt >= '2026-11-20T08:30'],
    [
      'a [from, to) range',
      { from: '2026-11-20T08:10:00Z', to: '2026-11-20T08:20:00Z' },
      (s) => s.createdAt >= '2026-11-20T08:10' && s.createdAt < '2026-11-20T08:20',
    ],
    ['wilayas, one unpadded', { wilayaCodes: '16,1' }, (s) => ['16', '01'].includes(s.wilayaCode)],
    ['a product, through its lines', { productId: PRODUCTS[1] }, (s) => s.productId === PRODUCTS[1]],
    ['a variant, through its lines', { variantId: VARIANTS[2] }, (s) => s.variantId === VARIANTS[2]],
    ['a product, inside a pack', { productId: PACKED_PRODUCT }, holdsPackedGoods],
    ['a variant, inside a pack', { variantId: PACKED_VARIANT }, holdsPackedGoods],
    ['the unassigned', { assignee: 'none' }, (s) => s.assigneeId === null],
    ['the caller as assignee', { assignee: 'me' }, (s) => s.assigneeId === AGENT_X],
    ['a delivery type', { deliveryType: 'stopdesk' }, (s) => s.deliveryType === 'stopdesk'],
    ['only duplicates', { duplicates: 'only' }, (s) => s.isTwin],
    ['no duplicates', { duplicates: 'hide' }, (s) => !s.isTwin],
    ['an offer', { offerId: OFFER }, (s) => s.offerIds.includes(OFFER)],
    ['a promo code, any case', { promoCode: 'summer10' }, (s) => s.promoCode !== null],
    ['a custom status', { customStatusId: CUSTOM_STATUS }, (s) => s.customStatusId === CUSTOM_STATUS],
    ['discounted orders', { hasDiscount: 'true' }, (s) => s.hasDiscount],
    ['an item count range', { itemCountMin: 2, itemCountMax: 3 }, (s) => s.itemCount >= 2 && s.itemCount <= 3],
  ])('narrows to %s', async (_name, query, keep) => {
    // Arrange
    const owner = await callerOf(fixtures.a);

    // Act
    const ids = await idsOf(owner, query);

    // Assert
    expect(ids.length).toBeGreaterThan(0);
    expect(ids).toEqual(expected(keep));
  });

  it.each([
    ['product', { productId: PACKED_PRODUCT }, ['cod_order_item_product', 'cod_order_item_component_product']],
    ['variant', { variantId: PACKED_VARIANT }, ['cod_order_item_variant', 'cod_order_item_component_variant']],
  ])('finds the lines and the packs of a %s through their indexes', async (_name, filter, indexes) => {
    // Arrange
    const businessId = toBusinessId(fixtures.a.businessId);
    const orders = server.app.get(TenantRepositoryFactory).for(CodOrderEntity);
    const [sql, parameters] = tenantQuery(new RequestTenantScope(toRequestContext(ctx), businessId), orders, LIST_ALIAS)
      .andWhere(listFilterWhere(filter, fixtures.a.businessId))
      .getQueryAndParameters();
    const runner = server.app.get(TransactionalConnection).rawConnection.createQueryRunner();

    // Act
    await runner.query('ANALYZE cod_order, cod_order_item, cod_order_item_component');
    await runner.startTransaction();
    let plan: string;
    try {
      await runner.query('SET LOCAL enable_seqscan = off');
      plan = JSON.stringify(await runner.query(`EXPLAIN ${sql}`, parameters));
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }

    // Assert
    for (const index of indexes) expect(plan).toMatch(new RegExp(`\\b${index}\\b`));
    expect(plan).not.toContain('Seq Scan');
  });

  it('ANDs fields and ORs the values of one field, through every page', async () => {
    // Arrange
    const owner = await callerOf(fixtures.a);
    const query = { wilayaCodes: '16,31', statuses: 'pending,confirmed', deliveryType: 'home', assignee: 'me' };

    // Act
    const ids = await idsOf(owner, query, 2);

    // Assert
    expect(ids.length).toBeGreaterThan(1);
    expect(ids).toEqual(
      expected(
        (s) =>
          ['16', '31'].includes(s.wilayaCode) &&
          ['Pending', 'Confirmed'].includes(s.status) &&
          s.deliveryType === 'home' &&
          s.assigneeId === AGENT_X,
      ),
    );
  });

  it('a disjoint tab and status list nothing', async () => {
    // Arrange
    const owner = await callerOf(fixtures.a);

    // Act
    const page = await pageOf(owner, { tab: 'ready', statuses: 'pending' });

    // Assert
    expect(page.items).toEqual([]);
    expect(page.pageInfo).toEqual({ startCursor: null, endCursor: null, hasNextPage: false, hasPreviousPage: false });
  });

  it('narrows to named stores, and a filter never widens an assigned-only reach', async () => {
    // Arrange: view-all on the first store only; the second shows AGENT_X's rows.
    const agent = await callerOf(fixtures.a, 1);
    const [first, second] = fixtures.a.stores;
    const reach = (s: FilterSeed) => s.storeId === first.id || s.assigneeId === AGENT_X;

    // Act
    const everything = await idsOf(agent, {});
    const unassigned = await idsOf(agent, { assignee: 'none' });
    const secondOnly = await idsOf(agent, { storeIds: second.id });

    // Assert
    expect(everything).toEqual(expected(reach));
    expect(unassigned).toEqual(expected((s) => s.storeId === first.id && s.assigneeId === null));
    expect(secondOnly).toEqual(expected((s) => s.storeId === second.id && s.assigneeId === AGENT_X));
  });

  it("never lists B's rows to A, and refuses B's store even beside A's own", async () => {
    // Arrange
    const ownerA = await callerOf(fixtures.a);
    const ownerB = await callerOf(fixtures.b);

    // Act
    const promoA = await idsOf(ownerA, { promoCode: 'SUMMER10', duplicates: 'only' });
    const allB = await idsOf(ownerB, {});
    const mixed = pageOf(ownerA, { storeIds: [fixtures.a.stores[0].id, fixtures.b.stores[0].id] });

    // Assert
    expect(promoA).toEqual(expected((s) => s.promoCode !== null && s.isTwin));
    expect(allB).toEqual(listOrderOf(seedsB));
    await expect(mixed).rejects.toThrow(CodOrderStoreRefusedError);
  });
});
