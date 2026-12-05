import type { BusinessFixture } from '@cod/testing';
import { orderListQuerySchema } from '@cod/shared';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { CodOrderSearchText1796000000003 } from '../../../../apps/server/src/migrations/1796000000003-cod-order-search-text';
import { COD_NORMALIZE_FOR_SEARCH_SQL } from '../../../../apps/server/src/migrations/1795600000001-storefront-search';
import { listFilterOf } from '../../domain/cod-order-list-filter';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import { CodOrderListRepository } from '../../infrastructure/cod-order-list.repository';
import { aQuotedDraft, intakeSuite, sql, submit } from './order-intake-http-kit';
import { aVariant } from './order-mechanics-kit';

// CI only (one local integration file per task, ADR 0018).
const suite = intakeSuite(957, 'test-cod-orders-search');
const PRICE = 2_500;
const PLACEMENTS_TIMEOUT_MS = 300_000;
/** Hamza seat, taa marbuta and alef maqsura, each typed the other way in a search (ADR 0014). */
const ARABIC_NAME = 'مؤمنة مصطفى';
const PRODUCT = 'قفطان مطرّز';
const PHONE = '0555123456';

interface Placed {
  readonly orderId: string;
  readonly orderNumber: string;
}

/** Places one order of `product` for `name` and `phone` in the first store of `business`. */
async function place(business: BusinessFixture, product: string, buyer: { name: string; phone: string }) {
  const store = business.stores[0];
  const variantId = await aVariant(suite.app, store, product, PRICE);
  const orderClient = { ...buyer, provinceCode: '16' as const, townOns: '1601' };
  const { draft } = await aQuotedDraft(suite.app, business, store, { variantId, extra: { orderClient } });
  const placed = await submit(suite.app, store.id, draft);
  if (placed.status !== 201) throw new Error(`placing failed: ${JSON.stringify(placed.body)}`);
  const [row] = await sql<Placed>(
    suite.app,
    `SELECT "orderId"::text AS "orderId", "orderNumber" FROM cod_order WHERE "phoneE164" = $1 AND "businessId" = $2`,
    [`+213${buyer.phone.slice(1)}`, business.businessId],
  );
  if (row === undefined) throw new Error('the placed order has no read-model row');
  return row;
}

/** The Vendure order ids `business`'s list answers for the search `q`. */
async function searched(business: BusinessFixture, q: string): Promise<string[]> {
  const ctx = asOperationContext(await suite.app.get(RequestContextService).create({ apiType: 'admin' }));
  const filter = listFilterOf(orderListQuerySchema.parse({ q }), { now: new Date() });
  const scope = { allStoreIds: business.stores.map((store) => store.id) };
  const entries = await suite.app
    .get(CodOrderListRepository)
    .list(ctx, { businessId: business.businessId, scope, filter, limit: 50 });
  return entries.map((entry) => entry.item.orderId);
}

const searchTextOfOrder = async (orderId: string): Promise<string | undefined> =>
  (
    await sql<{ text: string }>(suite.app, 'SELECT "searchText" AS text FROM cod_order WHERE "orderId" = $1', [orderId])
  )[0]?.text;

/** The order list search on `searchText` and the exact columns (P4.S2 Task 3, D4205): real placements, real SQL. */
describe('the order list search', () => {
  let amina: Placed;
  let other: Placed;

  beforeAll(async () => {
    // The kit builds tables with `synchronize`: the trigram extension and the SQL normaliser come from the migrations.
    await sql(suite.app, 'CREATE EXTENSION IF NOT EXISTS pg_trgm');
    await sql(suite.app, 'DROP FUNCTION IF EXISTS "cod_normalize_for_search"(text)');
    await sql(suite.app, COD_NORMALIZE_FOR_SEARCH_SQL);
    const { a, b } = suite.fixtures;
    amina = await place(a, PRODUCT, { name: ARABIC_NAME, phone: PHONE });
    other = await place(a, 'Burnous', { name: 'Karim Haddad', phone: '0661000002' });
    await place(b, PRODUCT, { name: ARABIC_NAME, phone: '0770000003' });
  }, PLACEMENTS_TIMEOUT_MS);

  it('finds an order by its number, its phone in any spelling, and its buyer name in Arabic variants', async () => {
    // Arrange
    const queries = [amina.orderNumber, '0555 12 34 56', '+213555123456', '555123456', 'مومنه', 'مصطفي'];

    // Act
    const answers = await Promise.all(queries.map((q) => searched(suite.fixtures.a, q)));

    // Assert
    for (const answer of answers) expect(answer).toEqual([amina.orderId]);
  });

  it('finds an order by a product name, the article stripped from the query', async () => {
    // Arrange, Act
    const byProduct = await searched(suite.fixtures.a, 'القفطان');
    const byOther = await searched(suite.fixtures.a, 'burnous');

    // Assert
    expect(byProduct).toEqual([amina.orderId]);
    expect(byOther).toEqual([other.orderId]);
  });

  it("never answers another business's order of the same buyer name", async () => {
    // Arrange, Act
    const answer = await searched(suite.fixtures.a, ARABIC_NAME);

    // Assert
    expect(answer).toEqual([amina.orderId]);
  });

  it('backfills the very text the intake wrote (CodOrderSearchText1796000000003)', async () => {
    // Arrange
    const written = await searchTextOfOrder(amina.orderId);
    await sql(suite.app, `UPDATE cod_order SET "searchText" = 'stale' WHERE "orderId" = $1`, [amina.orderId]);

    // Act
    await CodOrderSearchText1796000000003.backfill(suite.app.get(TransactionalConnection).rawConnection);

    // Assert
    expect(written).toContain('قفطان مطرز');
    expect(await searchTextOfOrder(amina.orderId)).toBe(written);
  });
});
