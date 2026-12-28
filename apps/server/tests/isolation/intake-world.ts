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

type VariantInput = Parameters<ProductVariantService['create']>[1][number];
// eslint-disable-next-line @typescript-eslint/no-unsafe-enum-assignment -- GlobalFlag lives in @vendure/common, not a dependency here
const UNTRACKED = 'FALSE' as VariantInput['trackInventory'];

export const CHALLENGE_HOST = 'challenge.localhost';
const TOKEN_PREFIX = 'synthetic-turnstile-';
const FAILING_PREFIX = `${TOKEN_PREFIX}fail-`;

export interface IntakeBusiness {
  readonly label: 'A' | 'B';
  readonly businessId: string;
  readonly storeId: string;
  readonly channelToken: string;
  readonly ownerEmail: string;
  readonly variantId: string;
}

export interface IntakeWorldPorts {
  readonly app: () => INestApplicationContext;
  readonly send: (call: StorefrontCall) => Promise<RawResponse>;
}

export const turnstileTokenFor = (storeId: string): string => `${TOKEN_PREFIX}${storeId}-${randomUUID()}`;

export const failingTurnstileToken = (): string => `${FAILING_PREFIX}${randomUUID()}`;

export function siteverifyAnswerOf(token: string): Record<string, unknown> {
  const storeId = token.startsWith(FAILING_PREFIX) ? null : (/^synthetic-turnstile-(\d+)-/.exec(token)?.[1] ?? null);
  if (storeId === null) return { success: false, 'error-codes': ['invalid-input-response'] };
  return { success: true, hostname: CHALLENGE_HOST, action: TURNSTILE_ACTIONS.codSubmit, cdata: storeId };
}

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

export interface DraftSpec {
  readonly phone: string;
  readonly turnstileToken?: string;
  readonly quantity?: number;
  readonly extra?: Readonly<Record<string, unknown>>;
}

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

export const submitTo = (ports: IntakeWorldPorts, storeId: string, draft: unknown): Promise<RawResponse> =>
  ports.send({ path: '/store/orders', method: 'POST', body: draft, signing: { kind: 'signed', storeId } });

export function acceptedOf(answer: RawResponse): PublicOrderAccepted {
  if (answer.status !== 201) throw new Error(`expected 201, got ${String(answer.status)} ${answer.body}`);
  return publicOrderAcceptedSchema.parse(JSON.parse(answer.body));
}

export async function placeIn(
  ports: IntakeWorldPorts,
  business: IntakeBusiness,
  spec: DraftSpec,
): Promise<PublicOrderAccepted> {
  return acceptedOf(await submitTo(ports, business.storeId, await quotedDraft(ports, business, spec)));
}
