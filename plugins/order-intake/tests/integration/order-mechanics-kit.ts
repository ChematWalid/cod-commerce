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
import type { BuiltOrder, OrderBuildRequest } from '../../domain/order-build';
import { VendureOrderWriter } from '../../infrastructure/vendure-order-writer';

type VariantInput = Parameters<ProductVariantService['create']>[1][number];
/** Stock is not tracked, as the catalog makes variants (store channels have no stock location of their own). */
// GlobalFlag lives in @vendure/common, which this package does not depend on; the value is its `FALSE` member.
// eslint-disable-next-line @typescript-eslint/no-unsafe-enum-assignment
const UNTRACKED = 'FALSE' as VariantInput['trackInventory'];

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

/** A product of one variant at `listPrice` in `store`, made through Vendure's services; its variant id. */
export async function aVariant(
  app: INestApplicationContext,
  store: StoreFixture,
  name: string,
  listPrice: number,
): Promise<string> {
  const ctx = await storeContext(app, store, 'admin');
  const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${store.id}`;
  const translation = { languageCode: LanguageCode.en, name, slug, description: '' };
  const product = await app.get(ProductService).create(ctx, { translations: [translation] });
  const [variant] = await app
    .get(ProductVariantService)
    .create(ctx, [
      { productId: product.id, sku: slug, price: listPrice, trackInventory: UNTRACKED, translations: [translation] },
    ]);
  if (variant === undefined) throw new Error(`${name} has no variant`);
  return String(variant.id);
}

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
  request: Omit<OrderBuildRequest, 'customerId'>,
): Promise<WriterRun> {
  const requestContext = await storeContext(app, store);
  const writer = app.get(VendureOrderWriter);
  const scope = { businessId: business.businessId as BusinessId };
  const built = await app.get(TenantTransaction).run(requestContext, scope, async (txCtx) => {
    const tx = asOperationContext(txCtx);
    const customerId = await writer.ensureGuest(tx, business.businessId, request.recipient);
    const order = await writer.buildOrder(tx, { ...request, customerId });
    await writer.addCodPayment(tx, order.orderId);
    await writer.transitionPending(tx, order.orderId);
    return order;
  });
  return { built, requestContext };
}

/** The order `orderId` with its lines, read on `ctx`'s channel. */
export async function orderOf(app: INestApplicationContext, ctx: RequestContext, orderId: string): Promise<Order> {
  const order = await app.get(OrderService).findOne(ctx, orderId);
  if (order === undefined) throw new Error(`order ${orderId} is missing`);
  return order;
}
