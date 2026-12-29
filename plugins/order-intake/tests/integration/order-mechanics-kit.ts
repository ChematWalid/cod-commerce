import { TenantTransaction } from '@cod/plugin-tenancy';
import type { BusinessId } from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import type { INestApplicationContext } from '@nestjs/common';
import {
  ChannelService,
  type Order,
  OrderService,
  LanguageCode,
  ProductService,
  ProductVariantService,
  type RequestContext,
  RequestContextService,
  TransactionalConnection,
} from '@vendure/core';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import type { BuiltOrder, OrderBuildRequest, QuotedLine } from '../../domain/order-build';
import type { OperationContext } from '../../domain/ports/operation-context.port';
import { VendureOrderWriter } from '../../infrastructure/vendure-order-writer';

type VariantInput = Parameters<ProductVariantService['create']>[1][number];
// GlobalFlag lives in @vendure/common, which this package does not depend on; the value is its `FALSE` member.
// eslint-disable-next-line @typescript-eslint/no-unsafe-enum-assignment
const UNTRACKED = 'FALSE' as VariantInput['trackInventory'];
// eslint-disable-next-line @typescript-eslint/no-unsafe-enum-assignment
const TRACKED = 'TRUE' as VariantInput['trackInventory'];

/** The buyer every order of the suite ships to. */
export const BUYER = { name: 'Amina Buyer', phoneE164: '+213555000001', provinceCode: '16', townOns: '1601' } as const;

/** Test-only SQL (test files are outside the data access gate). */
export const sqlOf =
  (app: INestApplicationContext) =>
  <T>(statement: string, parameters: readonly unknown[] = []): Promise<T[]> =>
    app.get(TransactionalConnection).rawConnection.query<T[]>(statement, [...parameters]);

/** A context on `store`'s own channel, as the storefront guard hands intake one. */
export async function storeContext(
  app: INestApplicationContext,
  store: StoreFixture,
  apiType: 'shop' | 'admin' = 'shop',
): Promise<RequestContext> {
  const channel = await app.get(ChannelService).getChannelFromToken(store.channelToken);
  return app.get(RequestContextService).create({ apiType, channelOrToken: channel });
}

/** The price and stock of a test variant. */
type VariantFields = Pick<VariantInput, 'price' | 'trackInventory' | 'stockOnHand'>;

/** A product of one variant with `fields` in `store`, made through Vendure's services; its variant id. */
async function aProductVariant(
  app: INestApplicationContext,
  store: StoreFixture,
  name: string,
  fields: VariantFields,
): Promise<string> {
  const ctx = await storeContext(app, store, 'admin');
  const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${store.id}`;
  const translation = { languageCode: LanguageCode.en, name, slug, description: '' };
  const product = await app.get(ProductService).create(ctx, { translations: [translation] });
  const [variant] = await app
    .get(ProductVariantService)
    .create(ctx, [{ productId: product.id, sku: slug, translations: [translation], ...fields }]);
  if (variant === undefined) throw new Error(`${name} has no variant`);
  return String(variant.id);
}

/** A variant at `listPrice` in `store` that does not track stock, as the catalog makes them; its id. */
export const aVariant = (
  app: INestApplicationContext,
  store: StoreFixture,
  name: string,
  listPrice: number,
): Promise<string> => aProductVariant(app, store, name, { price: listPrice, trackInventory: UNTRACKED });

/** A variant at `listPrice` in `store` that tracks stock and holds `stockOnHand` units; its id. */
export const aTrackedVariant = async (
  app: INestApplicationContext,
  store: StoreFixture,
  name: string,
  stock: { readonly listPrice: number; readonly stockOnHand: number },
): Promise<string> => {
  const variantId = await aProductVariant(app, store, name, {
    price: stock.listPrice,
    stockOnHand: stock.stockOnHand,
  });
  await app
    .get(ProductVariantService)
    .update(await storeContext(app, store, 'admin'), [{ id: Number(variantId), trackInventory: TRACKED }]);
  return variantId;
};

export type WriterRequest = Omit<OrderBuildRequest, 'customerId'> & { readonly lines: readonly QuotedLine[] };

/** The Vendure order of `request` for its buyer's guest customer, in `ArrangingPayment`. */
export async function buildThroughWriter(
  writer: VendureOrderWriter,
  tx: OperationContext,
  businessId: string,
  { lines, ...request }: WriterRequest,
): Promise<BuiltOrder> {
  const customerId = await writer.ensureGuest(tx, businessId, request.recipient);
  return writer.arrangeOrder(tx, await writer.openOrder(tx, lines), { ...request, customerId });
}

const STOP_ORDERS_SQL = `
INSERT INTO catalog_product_settings ("id", "businessId", "storeId", "productId", "isFragile", "allowParcelOpening",
  "allowOutOfStockOrders", "soldOut", "quantityRulesEnabled", "quantityMin", "quantityStep", "orderManagerIds",
  "customAttributes", "createdAt", "updatedAt")
SELECT variant.id, $2, $3, variant."productId", false, false, false, $4, false, 1, 1, '{}', '[]', now(), now()
FROM product_variant variant WHERE variant.id = $1`;

export const stopOrdersOf = (
  app: INestApplicationContext,
  { business, store }: { readonly business: BusinessFixture; readonly store: StoreFixture },
  variantId: string,
  soldOut = false,
): Promise<unknown> => sqlOf(app)(STOP_ORDERS_SQL, [variantId, business.businessId, store.id, soldOut]);

/** What an intake-like run did: the order it built, and whether the request context it started from was marked. */
export interface WriterRun {
  readonly built: BuiltOrder;
  readonly requestContext: RequestContext;
}

/**
 * Builds `request` the way intake does (D3405): one tenant transaction on the store's channel, the guest customer,
 * the build, the COD payment on the transaction's own context, then `Pending`.
 */
export async function placeThroughWriter(
  app: INestApplicationContext,
  business: BusinessFixture,
  store: StoreFixture,
  request: WriterRequest,
): Promise<WriterRun> {
  const requestContext = await storeContext(app, store);
  const writer = app.get(VendureOrderWriter);
  const scope = { businessId: business.businessId as BusinessId };
  const built = await app.get(TenantTransaction).run(requestContext, scope, async (txCtx) => {
    const tx = asOperationContext(txCtx);
    const order = await buildThroughWriter(writer, tx, business.businessId, request);
    await writer.addCodPayment(tx, order.orderId);
    await writer.transitionPending(tx, order.orderId);
    return order;
  });
  return { built, requestContext };
}

/**
 * Two intakes of `requests` that both build their order (and pass Vendure's unlocked stock check at
 * `ArrangingPayment`) before either adds its COD payment: the race of two buyers for the last units.
 */
export async function raceThroughWriter(
  app: INestApplicationContext,
  business: BusinessFixture,
  store: StoreFixture,
  requests: readonly WriterRequest[],
): Promise<PromiseSettledResult<BuiltOrder>[]> {
  const writer = app.get(VendureOrderWriter);
  const scope = { businessId: business.businessId as BusinessId };
  let arrive = (): void => undefined;
  let built = 0;
  const allBuilt = new Promise<void>((resolve) => {
    arrive = () => {
      built += 1;
      if (built === requests.length) resolve();
    };
  });
  const placeOne = async (request: WriterRequest): Promise<BuiltOrder> =>
    app.get(TenantTransaction).run(await storeContext(app, store), scope, async (txCtx) => {
      const tx = asOperationContext(txCtx);
      const order = await buildThroughWriter(writer, tx, business.businessId, request).finally(arrive);
      await allBuilt;
      await writer.addCodPayment(tx, order.orderId);
      await writer.transitionPending(tx, order.orderId);
      return order;
    });
  return Promise.allSettled(requests.map(placeOne));
}

/** The order `orderId` with its lines, read on `ctx`'s channel. */
export async function orderOf(app: INestApplicationContext, ctx: RequestContext, orderId: string): Promise<Order> {
  const order = await app.get(OrderService).findOne(ctx, orderId);
  if (order === undefined) throw new Error(`order ${orderId} is missing`);
  return order;
}
