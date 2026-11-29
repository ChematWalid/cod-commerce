import { asOperationContext, DeliveryDefaultsConvergeService } from '@cod/plugin-delivery-pricing';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import { RequestContextService } from '@vendure/core';
import { rawId, type RestAnswer, type StorefrontSuite } from './storefront-kit';

/** The cart-quote route under test. */
export const CART_QUOTE_PATH = '/store/cart-quote';
/** The list price of every product the cart-quote tests make, in DZD. */
export const LIST_PRICE = 4_900;
/** Algiers, home delivery: the destination every cart-quote body names unless it says otherwise. */
export const ALGIERS_HOME = { provinceCode: '16', stopdesk: false } as const;

const CREATE_PRODUCT = `mutation ($input: CreateCatalogProductInput!) {
  createCatalogProduct(input: $input) { product { id variants { id } } }
}`;
const CREATE_OFFER = `mutation ($input: CreateOfferInput!) { createOffer(input: $input) { id } }`;
const PUBLISH_OFFER = `mutation ($id: String!) { publishOffer(id: $id) { id } }`;
const ADD_CODES = `mutation ($offerId: String!, $codes: [OfferCodeInput!]!) {
  addOfferCodes(offerId: $offerId, codes: $codes) { code }
}`;

/** An offer as the Admin API takes it; `codes` are added before it is published. */
export interface OfferSpec {
  readonly kind: string;
  readonly title: string;
  readonly config: Readonly<Record<string, unknown>>;
  readonly method?: 'automatic' | 'codes';
  readonly eligibility?: Readonly<Record<string, unknown>>;
  readonly perBuyerLimit?: number;
  readonly targets?: readonly { refType: string; refId: string }[];
  readonly codes?: readonly string[];
}

/** Converges every store's default fee table, so a quote to Algiers resolves its delivery. */
export async function convergeDeliveryDefaults(suite: StorefrontSuite): Promise<void> {
  const ctx = await suite.kit.app.get(RequestContextService).create({ apiType: 'admin' });
  await suite.kit.app.get(DeliveryDefaultsConvergeService).convergeAll(asOperationContext(ctx));
}

/** A product of one variant in `store`, made by its owner, at `product.price` (default {@link LIST_PRICE}); its raw variant id. */
export async function aVariantOf(
  suite: StorefrontSuite,
  business: BusinessFixture,
  store: StoreFixture,
  { title, price = LIST_PRICE }: { readonly title: string; readonly price?: number },
): Promise<string> {
  await suite.kit.asOwner(business, store);
  const answer = await suite.kit.gql<{ createCatalogProduct: { product: { variants: { id: string }[] } } }>(
    CREATE_PRODUCT,
    { input: { status: 'active', price, title } },
  );
  const [variant] = answer.createCatalogProduct.product.variants;
  if (variant === undefined) throw new Error(`${title} has no variant`);
  return rawId(variant.id);
}

/** `spec` created, given its codes and published in `store` by its owner. */
export async function anActiveOffer(
  suite: StorefrontSuite,
  business: BusinessFixture,
  store: StoreFixture,
  spec: OfferSpec,
): Promise<string> {
  await suite.kit.asOwner(business, store);
  const { codes, ...input } = spec;
  const { createOffer } = await suite.kit.gql<{ createOffer: { id: string } }>(CREATE_OFFER, { input });
  if (codes !== undefined) {
    await suite.kit.gql(ADD_CODES, { offerId: createOffer.id, codes: codes.map((code) => ({ code })) });
  }
  await suite.kit.gql(PUBLISH_OFFER, { id: createOffer.id });
  return createOffer.id;
}

/** A variant target list of one variant. */
export const onVariant = (variantId: string): OfferSpec['targets'] => [{ refType: 'variant', refId: variantId }];

/** A cart-quote body for `quantity` of `variantId`, home delivery to Algiers, with `extra` fields. */
export const aCartBody = (
  variantId: string,
  quantity: number,
  extra: Readonly<Record<string, unknown>> = {},
): Record<string, unknown> => ({ lines: [{ variantId, quantity }], destination: ALGIERS_HOME, ...extra });

/** A cart quote signed for `storeId`. */
export const cartQuote = (suite: StorefrontSuite, body: unknown, storeId: string): Promise<RestAnswer> =>
  suite.kit.store(CART_QUOTE_PATH, storeId, { method: 'POST', body });
