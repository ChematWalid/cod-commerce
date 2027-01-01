import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { CATALOG_ERROR_CODES, CATALOG_MAX_PAGE_SIZE } from '@cod/shared';
import { failureOf } from '@cod/testing';
import { describe, expect, it } from 'vitest';
import { catalogSuite, PRODUCT, PRODUCTS, type ProductResult, rawId, UPDATE_PRODUCT } from './catalog-kit';

const suite = catalogSuite(1022, { plugins: [RbacPlugin], partitionedSchemas: [ACTIVITY_LOG_SCHEMA] });
const FIELDS = 'productId title allowOutOfStockOrders';
const OUTCOME = `changed { ${FIELDS} } notSoldOut`;
const UNKNOWN_ID = 'T_999999';
const STOP_REST = '/catalog/sold-out-products/stop-orders';
const SOLD_OUT = `query ($options: CatalogSoldOutListInput) {
  catalogSoldOutProducts(options: $options) { totalItems items { ${FIELDS} } }
}`;
const ALL = { options: { take: CATALOG_MAX_PAGE_SIZE } };
const SOLD_OUT_REST = `/catalog/sold-out-products?take=${String(CATALOG_MAX_PAGE_SIZE)}`;
const STOP = `mutation ($input: CatalogSoldOutOrdersInput!) { stopCatalogSoldOutOrders(input: $input) { ${OUTCOME} } }`;
const RESUME = `mutation ($input: CatalogSoldOutOrdersInput!) { resumeCatalogSoldOutOrders(input: $input) { ${OUTCOME} } }`;

interface SoldOutRow {
  readonly productId: string;
  readonly title: string;
  readonly allowOutOfStockOrders: boolean;
}
interface OrdersOutcome {
  readonly changed: readonly SoldOutRow[];
  readonly notSoldOut: readonly string[];
}
interface SoldOutAnswer {
  readonly catalogSoldOutProducts: { readonly items: SoldOutRow[]; readonly totalItems: number };
}

/** A product of the signed-in caller's active store, marked sold out unless `soldOut` is false. */
async function productOf(title: string, soldOut = true): Promise<ProductResult> {
  const product = await suite.kit.createProduct({ title });
  if (soldOut) await suite.kit.gql(UPDATE_PRODUCT, { id: product.id, input: { settings: { soldOut: true } } });
  return product;
}

const gatingOf = async (id: string): Promise<boolean | null> =>
  (await suite.kit.gql<{ catalogProduct: ProductResult }>(PRODUCT, { id })).catalogProduct.settings
    .allowOutOfStockOrders;

const stop = async (productIds: readonly string[]): Promise<OrdersOutcome> =>
  (await suite.kit.gql<{ stopCatalogSoldOutOrders: OrdersOutcome }>(STOP, { input: { productIds } }))
    .stopCatalogSoldOutOrders;

describe('sold-out products and stop / resume orders (AC6, D2108)', () => {
  it('lists the sold-out products of the active store over GraphQL and REST', async () => {
    // Arrange
    await suite.kit.asOwner(suite.fixtures.a);
    const lamp = await productOf('Sold-out lamp');
    const chair = await productOf('Chair in stock', false);

    // Act
    const { items } = (await suite.kit.gql<SoldOutAnswer>(SOLD_OUT, ALL)).catalogSoldOutProducts;
    const rest = await suite.kit.rest('GET', SOLD_OUT_REST);

    // Assert
    expect(items).toContainEqual({
      productId: lamp.id,
      title: 'Sold-out lamp',
      allowOutOfStockOrders: true,
    });
    expect(items.map((row) => row.productId)).not.toContain(chair.id);
    expect(rest.status).toBe(200);
    expect((rest.body as { items: unknown[] }).items).toContainEqual({
      productId: rawId(lamp.id),
      title: 'Sold-out lamp',
      allowOutOfStockOrders: true,
    });
  });

  it('stop orders makes a sold-out product not orderable, resume orders makes it orderable again', async () => {
    // Arrange
    await suite.kit.asOwner(suite.fixtures.a);
    const lamp = await productOf('Gated lamp');

    // Act
    const stopped = await stop([lamp.id]);
    const afterStop = await gatingOf(lamp.id);
    const resumed = await suite.kit.rest('POST', '/catalog/sold-out-products/resume-orders', {
      productIds: [rawId(lamp.id)],
    });

    // Assert
    expect(stopped).toEqual({
      changed: [{ productId: lamp.id, title: 'Gated lamp', allowOutOfStockOrders: false }],
      notSoldOut: [],
    });
    expect(afterStop).toBe(false);
    expect(resumed.status).toBe(200);
    expect(resumed.body).toEqual({
      changed: [{ productId: rawId(lamp.id), title: 'Gated lamp', allowOutOfStockOrders: true }],
      notSoldOut: [],
    });
    expect(await gatingOf(lamp.id)).toBe(true);
  });

  it('names what it changed and the asked product that is not sold out, over GraphQL and REST', async () => {
    await suite.kit.asOwner(suite.fixtures.a);
    const lamp = await productOf('Asked lamp');
    const chair = await productOf('Asked chair', false);

    const stopped = await stop([lamp.id, chair.id]);
    const again = await suite.kit.rest('POST', STOP_REST, { productIds: [lamp.id, chair.id].map(rawId) });

    const row = { title: 'Asked lamp', allowOutOfStockOrders: false };
    expect(stopped).toEqual({ changed: [{ productId: lamp.id, ...row }], notSoldOut: [chair.id] });
    expect(again.body).toEqual({ changed: [{ productId: rawId(lamp.id), ...row }], notSoldOut: [rawId(chair.id)] });
    expect(await gatingOf(chair.id)).toBe(true);
  });

  it('stop with no ids applies to every sold-out product of the active store only', async () => {
    // Arrange
    const { a } = suite.fixtures;
    await suite.kit.asOwner(a, a.stores[1]);
    const otherStore = await productOf('Other store lamp');
    await suite.kit.asOwner(a);
    const lamp = await productOf('Every lamp');
    const chair = await productOf('Every chair', false);

    // Act
    await suite.kit.gql(STOP, { input: {} });

    // Assert
    expect(await gatingOf(lamp.id)).toBe(false);
    expect(await gatingOf(chair.id)).toBe(true);
    await suite.kit.asOwner(a, a.stores[1]);
    expect(await gatingOf(otherStore.id)).toBe(true);
    await suite.kit.asOwner(a);
    await suite.kit.gql(RESUME, { input: {} });
    expect(await gatingOf(lamp.id)).toBe(true);
  });

  it("neither lists nor stops another business's sold-out product", async () => {
    // Arrange
    await suite.kit.asOwner(suite.fixtures.b);
    const foreign = await productOf('Foreign lamp');
    const foreignInStock = await productOf('Foreign chair', false);
    await suite.kit.asOwner(suite.fixtures.a);

    // Act
    const listed = await suite.kit.gql<SoldOutAnswer>(SOLD_OUT, ALL);
    const stopped = await stop([foreign.id, foreignInStock.id, UNKNOWN_ID]);
    const restStopped = await suite.kit.rest('POST', STOP_REST, {
      productIds: [foreign.id, foreignInStock.id, UNKNOWN_ID].map(rawId),
    });

    // Assert
    expect(listed.catalogSoldOutProducts.items.map((row) => row.productId)).not.toContain(foreign.id);
    expect(stopped).toEqual({ changed: [], notSoldOut: [] });
    expect(restStopped.body).toEqual({ changed: [], notSoldOut: [] });
    await suite.kit.asOwner(suite.fixtures.b);
    expect(await gatingOf(foreign.id)).toBe(true);
  });

  it('shows the sold-out tab of the admin list', async () => {
    // Arrange
    await suite.kit.asOwner(suite.fixtures.a);
    const lamp = await productOf('Tab lamp');
    const chair = await productOf('Tab chair', false);

    // Act
    const { catalogProducts } = await suite.kit.gql<{ catalogProducts: { items: { id: string }[] } }>(PRODUCTS, {
      options: { tab: 'sold-out', take: CATALOG_MAX_PAGE_SIZE },
    });

    // Assert
    const ids = catalogProducts.items.map((item) => item.id);
    expect(ids).toContain(lamp.id);
    expect(ids).not.toContain(chair.id);
  });

  it('pages the sold-out products and counts them all, over GraphQL and REST', async () => {
    // Arrange
    await suite.kit.asOwner(suite.fixtures.a);
    await productOf('Paged lamp one');
    await productOf('Paged lamp two');
    const all = (await suite.kit.gql<SoldOutAnswer>(SOLD_OUT, ALL)).catalogSoldOutProducts;

    // Act
    const page = (await suite.kit.gql<SoldOutAnswer>(SOLD_OUT, { options: { skip: 1, take: 1 } }))
      .catalogSoldOutProducts;
    const rest = await suite.kit.rest('GET', '/catalog/sold-out-products?skip=1&take=1');

    // Assert
    expect(page.totalItems).toBe(all.totalItems);
    expect(page.items.map((row) => row.productId)).toEqual([all.items[1]?.productId]);
    expect(rest.status).toBe(200);
    expect((rest.body as { items: unknown[]; totalItems: number }).totalItems).toBe(all.totalItems);
    expect((rest.body as { items: unknown[] }).items).toHaveLength(1);
  });

  it('refuses a sold-out page of more than 100 products', async () => {
    // Arrange
    await suite.kit.asOwner(suite.fixtures.a);

    // Act
    const failure = await failureOf(suite.kit.gql(SOLD_OUT, { options: { take: CATALOG_MAX_PAGE_SIZE + 1 } }));
    const rest = await suite.kit.rest('GET', `/catalog/sold-out-products?take=${String(CATALOG_MAX_PAGE_SIZE + 1)}`);

    // Assert
    expect(failure.codes).toEqual([CATALOG_ERROR_CODES.INVALID_INPUT]);
    expect(rest.status).toBe(400);
  });

  it('refuses stop orders with more than 100 ids (D2141)', async () => {
    // Arrange
    await suite.kit.asOwner(suite.fixtures.a);
    const productIds = Array.from({ length: CATALOG_MAX_PAGE_SIZE + 1 }, (_, index) => String(index + 1));

    // Act
    const failure = await failureOf(suite.kit.gql(STOP, { input: { productIds } }));

    // Assert
    expect(failure.codes).toEqual([CATALOG_ERROR_CODES.INVALID_INPUT]);
  });

  it('refuses a viewer stopping orders', async () => {
    // Arrange
    const { a } = suite.fixtures;
    await suite.kit.signInAsMember(a, ['catalog.products.view'], [a.stores[0]]);

    // Act
    const failure = await failureOf(suite.kit.gql(STOP, { input: {} }));

    // Assert
    expect(failure.codes).toEqual(['FORBIDDEN']);
  });
});
