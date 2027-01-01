import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { CatalogPlugin } from '@cod/plugin-catalog';
import {
  asOperationContext as asDeliveryContext,
  DeliveryDefaultsConvergeService,
  DeliveryPricingPlugin,
} from '@cod/plugin-delivery-pricing';
import { GeoPlugin, GeoSeedService } from '@cod/plugin-geo';
import {
  asOperationContext as asOffersContext,
  OfferAdminService,
  OffersPlugin,
  PricingService,
  PUBLIC_QUOTE_OPTIONS,
} from '@cod/plugin-offers';
import { PlatformFlagsPlugin } from '@cod/plugin-platform-flags';
import { PlatformJobsPlugin } from '@cod/plugin-platform-jobs';
import { OUTBOX_SCHEMAS, PlatformOutboxPlugin } from '@cod/plugin-platform-outbox';
import { PartitionMaintenanceService, PlatformPartitionsPlugin } from '@cod/plugin-platform-partitions';
import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import {
  type PartitionedTableSchema,
  type PublicOrderAccepted,
  type PublicOrderDraftInput,
  publicOrderDraftSchema,
  type PublicQuote,
  type Quote,
  toBusinessId,
  toStoreId,
} from '@cod/shared';
import {
  type BusinessFixture,
  createPluginTestEnvironment,
  createTwoBusinesses,
  loadPluginTestDbConfig,
  PLUGIN_TEST_INITIAL_DATA,
  type StoreFixture,
  type TwoBusinesses,
  withPartitionedSchemas,
} from '@cod/testing';
import type { INestApplication } from '@nestjs/common';
import { OrderService, RequestContextService, type VendureConfig } from '@vendure/core';
import { afterAll, beforeAll } from 'vitest';
import { intakeQuoteRequestOf } from '../../domain/intake-request';
import type { IntakeChallengeOptions } from '../../infrastructure/plugin-options';
import { isPackContentLine } from '../../infrastructure/vendure/order-custom-fields';
import { VISITOR_EVENT_SCHEMA } from '../../infrastructure/visitor-event-schema';
import { OrderIntakePlugin } from '../../order-intake.plugin';
import {
  SIGNED_CLIENT_IP_TEST_HEADER,
  SIGNED_STORE_TEST_HEADER,
  SignedStoreTestPlugin,
} from '../fixtures/signed-store.plugin';
import { quoteKeysFromEnv } from './order-intake-test-plugins';
import { sqlOf, storeContext } from './order-mechanics-kit';

const TEST_REDIS_URL = process.env['REDIS_URL'] ?? 'redis://localhost:6380';
const BOOT_TIMEOUT_MS = 120_000;
/** The order route under test. */
export const ORDERS_PATH = '/store/orders';

/** A REST answer. */
export interface RestAnswer {
  readonly status: number;
  readonly body: unknown;
}

/** What a suite shares once its server booted. */
export interface IntakeSuite {
  app: INestApplication;
  fixtures: TwoBusinesses;
  environment: ReturnType<typeof createPluginTestEnvironment>;
}

/** What a suite adds to the intake's server: more plugins, and the Turnstile check against a stub. */
export interface IntakeSuiteOptions {
  readonly extra?: NonNullable<VendureConfig['plugins']>;
  /** Read when the server boots, so a stub started in an earlier `beforeAll` can lend its address. */
  readonly challenge?: IntakeChallengeOptions;
  /** Partitioned tables the extra plugins need, such as rbac's activity log. */
  readonly partitionedSchemas?: readonly PartitionedTableSchema[];
  readonly statementsBeforeStores?: readonly string[];
  /** The header a test names its client address with; empty (the default) means the socket's address. */
  readonly clientIpHeader?: string;
}

/** A test server with the intake behind the stand-in signature, geo's towns and the default fee tables. */
function intakeEnvironment(
  snowflakeWorkerId: number,
  appEnv: string,
  { extra = [], challenge, partitionedSchemas = [], clientIpHeader = '' }: IntakeSuiteOptions,
): ReturnType<typeof createPluginTestEnvironment> {
  const environment = createPluginTestEnvironment({
    plugins: [
      PlatformPartitionsPlugin,
      RateLimitPlugin.init({ redisUrl: TEST_REDIS_URL, clientIpHeader }),
      TenancyPlugin.init({ redisUrl: TEST_REDIS_URL, platformDomain: 'localhost', snowflakeWorkerId }),
      PlatformJobsPlugin.init({ redisUrl: TEST_REDIS_URL, appEnv }),
      PlatformFlagsPlugin.init({ redisUrl: TEST_REDIS_URL, appEnv }),
      PlatformOutboxPlugin,
      CatalogPlugin,
      OffersPlugin.init({ quoteKeys: quoteKeysFromEnv() }),
      GeoPlugin,
      DeliveryPricingPlugin,
      SignedStoreTestPlugin,
      OrderIntakePlugin.init({ redisUrl: TEST_REDIS_URL, appEnv, challenge }),
      ...extra,
    ],
    db: loadPluginTestDbConfig(process.env),
  });
  withPartitionedSchemas(
    environment.server,
    [...OUTBOX_SCHEMAS, VISITOR_EVENT_SCHEMA, ...partitionedSchemas],
    PartitionMaintenanceService,
  );
  return environment;
}

/** Boots the intake test server for the file, makes A and B with priced delivery, and stops it after the file. */
export function intakeSuite(snowflakeWorkerId: number, appEnv: string, options: IntakeSuiteOptions = {}): IntakeSuite {
  const environment = intakeEnvironment(snowflakeWorkerId, appEnv, options);
  const suite = { environment } as IntakeSuite;
  beforeAll(async () => {
    await environment.server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    suite.app = environment.server.app;
    await suite.app.get(GeoSeedService).converge();
    for (const statement of options.statementsBeforeStores ?? []) await sqlOf(suite.app)(statement);
    suite.fixtures = await createTwoBusinesses(environment.adminClient);
    const ctx = await suite.app.get(RequestContextService).create({ apiType: 'admin' });
    await suite.app.get(DeliveryDefaultsConvergeService).convergeAll(asDeliveryContext(ctx));
  }, BOOT_TIMEOUT_MS);
  afterAll(async () => {
    await environment.server.destroy();
  });
  return suite;
}

/** `POST /store/orders` signed for `storeId`, from `clientIp` when given. */
export function submit(app: INestApplication, storeId: string, body: unknown, clientIp?: string): Promise<RestAnswer> {
  return signedPost(app, { path: ORDERS_PATH, storeId, body, ...(clientIp === undefined ? {} : { clientIp }) });
}

/** A store route call: the path, the store the stand-in signature covers, the body and the named buyer address. */
export interface SignedPost {
  readonly path: string;
  readonly storeId: string;
  readonly body: unknown;
  readonly clientIp?: string;
}

/** A POST to a signed store route on the suite's server. */
export async function signedPost(app: INestApplication, post: SignedPost): Promise<RestAnswer> {
  const response = await signedFetch(app, post);
  const text = await response.text();
  return { status: response.status, body: text === '' ? null : (JSON.parse(text) as unknown) };
}

/** A POST to a signed store route, answered as the raw response, for a test that reads its headers. */
export function signedFetch(app: INestApplication, { path, storeId, body, clientIp }: SignedPost): Promise<Response> {
  const { port } = (app.getHttpServer() as Server).address() as AddressInfo;
  return fetch(`http://localhost:${String(port)}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      [SIGNED_STORE_TEST_HEADER]: storeId,
      ...(clientIp === undefined ? {} : { [SIGNED_CLIENT_IP_TEST_HEADER]: clientIp }),
    },
    body: JSON.stringify(body),
  });
}

/** What a draft varies: the cart, the buyer's phone, the device and extra fields. */
export interface DraftSpec {
  readonly variantId: string;
  readonly quantity?: number;
  readonly phone?: string;
  readonly deviceId?: string;
  readonly extra?: Partial<PublicOrderDraftInput>;
}

/** A draft of `spec` to Alger-Centre, home delivery, without its token yet. */
export function aDraftOf(spec: DraftSpec): PublicOrderDraftInput {
  return {
    quoteToken: 'pending',
    stopdesk: false,
    codes: [],
    deviceId: spec.deviceId ?? randomUUID(),
    pageMs: 15_000,
    formMs: 9_000,
    overweightFeeShown: 0,
    orderClient: { name: 'Amina Buyer', phone: spec.phone ?? '0555123456', provinceCode: '16', townOns: '1601' },
    orderItems: [{ variantId: spec.variantId, quantity: spec.quantity ?? 1 }],
    ...spec.extra,
  };
}

/** The public quote of `draft`'s cart in `store`, as the storefront's cart quote prices it (D3317). */
export async function publicQuoteOf(
  app: INestApplication,
  business: BusinessFixture,
  store: StoreFixture,
  draft: PublicOrderDraftInput,
): Promise<Quote> {
  const request = intakeQuoteRequestOf(publicOrderDraftSchema.parse(draft));
  const scope = { businessId: toBusinessId(business.businessId), storeId: toStoreId(store.id) };
  const ctx = asOffersContext(await storeContext(app, store));
  return app.get(PricingService).quoteForScope(ctx, scope, request, PUBLIC_QUOTE_OPTIONS);
}

/** A draft of `spec` carrying the token of its public quote; answers both. */
export async function aQuotedDraft(
  app: INestApplication,
  business: BusinessFixture,
  store: StoreFixture,
  spec: DraftSpec,
): Promise<{ draft: PublicOrderDraftInput; quote: Quote }> {
  const unsigned = aDraftOf(spec);
  const quote = await publicQuoteOf(app, business, store, unsigned);
  if (quote.quoteToken === null) throw new Error('the public quote carries no token');
  return { draft: { ...unsigned, quoteToken: quote.quoteToken }, quote };
}

/** Test-only SQL on the suite's server. */
export const sql = <T>(app: INestApplication, statement: string, parameters: readonly unknown[] = []): Promise<T[]> =>
  sqlOf(app)<T>(statement, parameters);

/** A published first-order offer of 20 % on `variantId` in `store` (audience `first`, D3416). */
export async function aFirstOrderOffer(
  app: INestApplication,
  business: BusinessFixture,
  store: StoreFixture,
  variantId: string,
): Promise<void> {
  const scope = { businessId: toBusinessId(business.businessId), storeId: toStoreId(store.id) };
  const ctx = asOffersContext(await storeContext(app, store, 'admin'));
  const offers = app.get(OfferAdminService);
  const draft = await offers.createDraft(ctx, scope, {
    kind: 'product_discount',
    title: 'First order',
    config: { valueType: 'percent', value: 20, appliesTo: 'targets' },
    targets: [{ refType: 'variant', refId: variantId }],
    eligibility: { audience: 'first' },
  });
  await offers.publish(ctx, scope, draft.id);
}

/** The 201 body of an answer. */
export const accepted = (answer: RestAnswer): PublicOrderAccepted => answer.body as PublicOrderAccepted;

/** The fresh quote of a 409 answer. */
export const quoteOf = (answer: RestAnswer): PublicQuote => (answer.body as { quote: PublicQuote }).quote;

/** How many `cod_order` rows match `where` (a test-only SQL condition on `$1`). */
export async function codOrdersWhere(app: INestApplication, where: string, value: string): Promise<number> {
  const rows = await sql<{ n: number }>(app, `SELECT count(*)::int AS n FROM cod_order WHERE ${where} = $1`, [value]);
  return rows[0]?.n ?? 0;
}

/** The totals a `cod_order` row stores, and the same facts read from its Vendure order (`status` is its state). */
export interface OrderTotals {
  orderId: number;
  total: number;
  discountTotal: number;
  itemCount: number;
  status: string;
}

/** The `cod_order` row `codOrderId` and its Vendure order in `store`, as the same totals, side by side. */
export async function storedAndVendureTotals(
  app: INestApplication,
  store: StoreFixture,
  codOrderId: string,
): Promise<{ stored: OrderTotals; vendure: OrderTotals }> {
  const [stored] = await sql<OrderTotals>(
    app,
    'SELECT "orderId", total, "discountTotal", "itemCount", status FROM cod_order WHERE id = $1',
    [codOrderId],
  );
  if (stored === undefined) throw new Error('the order has no cod_order row');
  const order = await app.get(OrderService).findOne(await storeContext(app, store), String(stored.orderId));
  if (order === undefined) throw new Error('the Vendure order is missing');
  const discounts = order.discounts.reduce((sum, discount) => sum + discount.amountWithTax, 0);
  const vendure = {
    orderId: Number(order.id),
    total: order.totalWithTax,
    discountTotal: 0 - discounts,
    itemCount: order.lines.filter((line) => !isPackContentLine(line)).reduce((sum, line) => sum + line.quantity, 0),
    status: order.state,
  };
  return { stored, vendure };
}
