import { randomUUID } from 'node:crypto';
import { asOperationContext, ProvisionBusinessService, type ProvisionedBusiness } from '@cod/plugin-tenancy';
import {
  publicOrderAcceptedSchema,
  type PublicOrderAccepted,
  type PublicOrderDraftInput,
  publicOrderDraftSchema,
  publicQuoteSchema,
  quoteRequestOfDraft,
  TURNSTILE_ACTIONS,
} from '@cod/shared';
import type { INestApplicationContext } from '@nestjs/common';
import {
  ChannelService,
  LanguageCode,
  ProductService,
  ProductVariantService,
  type RequestContext,
  RequestContextService,
  TransactionalConnection,
} from '@vendure/core';
import type { RawResponse } from '../e2e/support/signed-request';
import { ALGER, ALGER_CENTRE } from './delivery-pricing-operations';
import type { StorefrontCall } from './cases/storefront-types';

/**
 * The world of the P3.S4a intake isolation file: two businesses with one store and one priced variant each, and the
 * calls a storefront makes to order there (a signed cart quote, then a signed submit with its token). Turnstile
 * tokens are synthetic: the local siteverify stub reads the store a token was issued for out of the token itself.
 */

type VariantInput = Parameters<ProductVariantService['create']>[1][number];
// GlobalFlag lives in @vendure/common, which the server does not depend on; the value is its `FALSE` member, as the
// catalog makes variants (store channels have no stock location of their own).
// eslint-disable-next-line @typescript-eslint/no-unsafe-enum-assignment
const UNTRACKED = 'FALSE' as VariantInput['trackInventory'];

/** The host of the challenge page the intake under test expects tokens from (D3412). */
export const CHALLENGE_HOST = 'challenge.localhost';
const TOKEN_PREFIX = 'synthetic-turnstile-';
const FAILING_PREFIX = `${TOKEN_PREFIX}fail-`;

/** A business of the world: its provisioned rows, its store's channel token and the variant its store sells. */
export interface IntakeBusiness {
  readonly label: 'A' | 'B';
  readonly businessId: string;
  readonly storeId: string;
  readonly channelToken: string;
  readonly ownerEmail: string;
  readonly variantId: string;
}

/** How the world reaches the server: a signed storefront call, and the booted app. */
export interface IntakeWorldPorts {
  readonly app: () => INestApplicationContext;
  readonly send: (call: StorefrontCall) => Promise<RawResponse>;
}

/** A Turnstile token the stub passes as issued on `storeId`'s challenge page (its `cdata`); single-use. */
export const turnstileTokenFor = (storeId: string): string => `${TOKEN_PREFIX}${storeId}-${randomUUID()}`;

/** A Turnstile token the stub refuses. */
export const failingTurnstileToken = (): string => `${FAILING_PREFIX}${randomUUID()}`;

/** What the stub answers for `token`: a genuine `cod_submit` answer for the store the token names, or a refusal. */
export function siteverifyAnswerOf(token: string): Record<string, unknown> {
  const storeId = token.startsWith(FAILING_PREFIX) ? null : (/^synthetic-turnstile-(\d+)-/.exec(token)?.[1] ?? null);
  if (storeId === null) return { success: false, 'error-codes': ['invalid-input-response'] };
  return { success: true, hostname: CHALLENGE_HOST, action: TURNSTILE_ACTIONS.codSubmit, cdata: storeId };
}

/** Test-only SQL on the server's connection (test files are outside the data access gate). */
export const sqlOf =
  (app: INestApplicationContext) =>
  <T>(statement: string, parameters: readonly unknown[] = []): Promise<T[]> =>
    app.get(TransactionalConnection).rawConnection.query<T[]>(statement, [...parameters]);

async function channelContext(app: INestApplicationContext, channelId: number): Promise<RequestContext> {
  const contexts = app.get(RequestContextService);
  const channel = await app.get(ChannelService).findOne(await contexts.create({ apiType: 'admin' }), channelId);
  if (channel === undefined) throw new Error(`channel ${String(channelId)} is missing`);
  return contexts.create({ apiType: 'admin', channelOrToken: channel });
}

/** A product of one untracked variant at `price` on `channelId`, made through Vendure's services; the variant id. */
export async function aVariant(
  app: INestApplicationContext,
  channelId: number,
  name: string,
  price: number,
): Promise<string> {
  const ctx = await channelContext(app, channelId);
  const slug = `${name.toLowerCase()}-${String(channelId)}-${randomUUID().slice(0, 8)}`;
  const translation = { languageCode: LanguageCode.en, name, slug, description: '' };
  const product = await app.get(ProductService).create(ctx, { translations: [translation] });
  const [variant] = await app
    .get(ProductVariantService)
    .create(ctx, [{ productId: product.id, sku: slug, translations: [translation], price, trackInventory: UNTRACKED }]);
  if (variant === undefined) throw new Error(`${name} has no variant`);
  return String(variant.id);
}

/** Provisions business `label` with its owner, store and a variant at `price`. */
export async function provisionIntakeBusiness(
  app: INestApplicationContext,
  spec: { readonly label: 'A' | 'B'; readonly suffix: string; readonly password: string; readonly price: number },
): Promise<IntakeBusiness> {
  const { label, suffix } = spec;
  const ctx = await app.get(RequestContextService).create({ apiType: 'admin' });
  const ownerEmail = `p3-intake-${label.toLowerCase()}-${suffix}@example.test`;
  const provisioned: ProvisionedBusiness = await app.get(ProvisionBusinessService).provision(asOperationContext(ctx), {
    name: `P3 Intake ${label}`,
    owner: { emailAddress: ownerEmail, firstName: label, lastName: 'Owner', password: spec.password },
    store: { name: `P3 Intake Store ${label}`, subdomain: `p3in${label.toLowerCase()}${suffix}`, language: 'fr' },
  });
  const { store } = provisioned;
  const channel = await channelContext(app, store.channelId);
  return {
    label,
    businessId: provisioned.business.id,
    storeId: store.id,
    channelToken: channel.channel.token,
    ownerEmail,
    variantId: await aVariant(app, store.channelId, `Kaftan${label}`, spec.price),
  };
}

/** What a draft varies: the buyer's phone, the Turnstile token and keys beside the contract's. */
export interface DraftSpec {
  readonly phone: string;
  readonly turnstileToken?: string;
  /** Units of the one line; 1 when absent. */
  readonly quantity?: number;
  readonly extra?: Readonly<Record<string, unknown>>;
}

/** A draft of `spec.quantity` (1) units of `variantId` to Alger-Centre, home delivery, before its quote token. */
function unquotedDraft(variantId: string, spec: DraftSpec): PublicOrderDraftInput {
  return {
    quoteToken: 'pending',
    stopdesk: false,
    codes: [],
    deviceId: randomUUID(),
    pageMs: 15_000,
    formMs: 9_000,
    overweightFeeShown: 0,
    orderClient: { name: 'Isolation Buyer', phone: spec.phone, provinceCode: ALGER, townOns: String(ALGER_CENTRE) },
    orderItems: [{ variantId, quantity: spec.quantity ?? 1 }],
    ...(spec.turnstileToken === undefined ? {} : { turnstileToken: spec.turnstileToken }),
  };
}

/** The draft of `spec` in `business`'s store, carrying the token its signed cart quote answered. */
export async function quotedDraft(
  ports: IntakeWorldPorts,
  business: IntakeBusiness,
  spec: DraftSpec,
): Promise<Record<string, unknown>> {
  const draft = unquotedDraft(business.variantId, spec);
  const body = quoteRequestOfDraft(publicOrderDraftSchema.parse(draft));
  const signing = { kind: 'signed', storeId: business.storeId } as const;
  const answer = await ports.send({ path: '/store/cart-quote', method: 'POST', body, signing });
  const token = publicQuoteSchema.parse(JSON.parse(answer.body)).quoteToken;
  if (token === null) throw new Error(`${business.label}'s cart quote carries no token: ${answer.body}`);
  return { ...draft, quoteToken: token, ...spec.extra };
}

/** `POST /store/orders` of `draft`, signed for `storeId`. */
export const submitTo = (ports: IntakeWorldPorts, storeId: string, draft: unknown): Promise<RawResponse> =>
  ports.send({ path: '/store/orders', method: 'POST', body: draft, signing: { kind: 'signed', storeId } });

/** The 201 body of a submit, or a thrown error naming what came back. */
export function acceptedOf(answer: RawResponse): PublicOrderAccepted {
  if (answer.status !== 201) throw new Error(`expected 201, got ${String(answer.status)} ${answer.body}`);
  return publicOrderAcceptedSchema.parse(JSON.parse(answer.body));
}

/** Quotes and submits `spec` in `business`'s own store; the 201 body. */
export async function placeIn(
  ports: IntakeWorldPorts,
  business: IntakeBusiness,
  spec: DraftSpec,
): Promise<PublicOrderAccepted> {
  return acceptedOf(await submitTo(ports, business.storeId, await quotedDraft(ports, business, spec)));
}
