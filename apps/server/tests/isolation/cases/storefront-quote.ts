import { ALGER } from '../delivery-pricing-operations';
import type {
  StorefrontCall,
  StorefrontExpectation,
  StorefrontHoldings,
  StorefrontIsolationCase,
  StorefrontPair,
  StorefrontSigning,
} from './storefront-types';

/**
 * The P3 isolation cells of the storefront quotes (P3.S3, D3301, D3303): a store prices only its own variants and
 * products. Another store's id, of another business or of the caller's own sibling store, gets exactly the answer of an
 * id no store holds: no price, no name, nothing that tells "foreign" from "unknown". Each cell runs from A against B
 * and from B against A.
 */

/** A core id inside the column's range that no seeded row reaches: the "unknown id" every control names. */
export const UNKNOWN_CORE_ID = '2147483000';

const CART_QUOTE = 'POST /store/cart-quote';
const SHIPPING_QUOTE = 'POST /store/shipping-quote';
const CART_PATH = '/store/cart-quote';
const SHIPPING_PATH = '/store/shipping-quote';

const signedFor = (storeId: string): StorefrontSigning => ({ kind: 'signed', storeId });

/** A cart quote of one unit of `variantId`, home delivery to Algiers. */
const cartQuote = (variantId: string, signing: StorefrontSigning): StorefrontCall => ({
  path: CART_PATH,
  method: 'POST',
  body: { lines: [{ variantId, quantity: 1 }], destination: { provinceCode: ALGER, stopdesk: false } },
  signing,
});

/** A delivery quote of one unit of `productId`, home delivery to Algiers. */
export const shippingQuote = (productId: string, signing: StorefrontSigning): StorefrontCall => ({
  path: SHIPPING_PATH,
  method: 'POST',
  body: { provinceCode: ALGER, stopdesk: false, items: [{ productId, quantity: 1 }] },
  signing,
});

type IdOf = (holdings: StorefrontHoldings) => string;
type StoreOf = (pair: StorefrontPair) => string;

/** Answers as `quote` of an unknown id signed for the same store; the sent id may come back in place of it. */
function matchesUnknown(
  quote: (id: string, signing: StorefrontSigning) => StorefrontCall,
  sent: (pair: StorefrontPair) => string,
  store: StoreOf,
): StorefrontExpectation {
  return {
    kind: 'matches',
    control: (pair) => quote(UNKNOWN_CORE_ID, signedFor(store(pair))),
    echoes: (pair) => [[sent(pair), UNKNOWN_CORE_ID]],
  };
}

const variantOf: IdOf = (holdings) => holdings.variantId;
const productOf: IdOf = (holdings) => holdings.productId;
const attackerStore: StoreOf = (pair) => pair.attacker.storeId;
const siblingStore: StoreOf = (pair) => pair.attacker.siblingStoreId;

/** The cart quote's cells: its own variant priced, a foreign one answered as unknown. */
const CART_CASES: readonly StorefrontIsolationCase[] = [
  {
    id: 'storefront.cart-quote-own-variant',
    endpoint: CART_QUOTE,
    title: "A's signed cart quote of A's variant is available and names A's variant only",
    call: (pair) => cartQuote(variantOf(pair.attacker), signedFor(attackerStore(pair))),
    expect: {
      kind: 'answers',
      shows: (pair) => ['"available":true', `"variantId":"${variantOf(pair.attacker)}"`],
      hides: (pair) => [`"${variantOf(pair.victim)}"`],
    },
    reachesGuard: true,
  },
  {
    id: 'storefront.cart-quote-victim-variant',
    endpoint: CART_QUOTE,
    title: "A's signed cart quote of B's variant answers as an unknown variant: unavailable, no price of B's",
    call: (pair) => cartQuote(variantOf(pair.victim), signedFor(attackerStore(pair))),
    expect: matchesUnknown(cartQuote, (pair) => variantOf(pair.victim), attackerStore),
    reachesGuard: true,
  },
  {
    id: 'storefront.cart-quote-sibling-store',
    endpoint: CART_QUOTE,
    title: "A cart quote signed for A's second store of A's first store's variant answers as an unknown variant",
    call: (pair) => cartQuote(variantOf(pair.attacker), signedFor(siblingStore(pair))),
    expect: matchesUnknown(cartQuote, (pair) => variantOf(pair.attacker), siblingStore),
    reachesGuard: true,
  },
];

/** The delivery quote's cells: its own product resolved, a foreign one answered as unknown. */
const SHIPPING_CASES: readonly StorefrontIsolationCase[] = [
  {
    id: 'storefront.shipping-quote-own-product',
    endpoint: SHIPPING_QUOTE,
    title: "A's signed delivery quote of A's product to Algiers resolves with A's fee table",
    call: (pair) => shippingQuote(productOf(pair.attacker), signedFor(attackerStore(pair))),
    expect: { kind: 'answers', shows: () => ['"resolved":true'], hides: (pair) => [`"${productOf(pair.victim)}"`] },
    reachesGuard: true,
  },
  {
    id: 'storefront.shipping-quote-victim-product',
    endpoint: SHIPPING_QUOTE,
    title: "A's signed delivery quote of B's product answers exactly as an unknown product",
    call: (pair) => shippingQuote(productOf(pair.victim), signedFor(attackerStore(pair))),
    expect: matchesUnknown(shippingQuote, (pair) => productOf(pair.victim), attackerStore),
    reachesGuard: true,
  },
  {
    id: 'storefront.shipping-quote-sibling-store',
    endpoint: SHIPPING_QUOTE,
    title: "A delivery quote signed for A's second store of A's first store's product answers as an unknown product",
    call: (pair) => shippingQuote(productOf(pair.attacker), signedFor(siblingStore(pair))),
    expect: matchesUnknown(shippingQuote, (pair) => productOf(pair.attacker), siblingStore),
    reachesGuard: true,
  },
];

/** Quotes whose store comes from anything but the signature: refused before the store guard (D111). */
const SIGNING_CASES: readonly StorefrontIsolationCase[] = [
  {
    id: 'storefront.cart-quote-unsigned-store-header',
    endpoint: CART_QUOTE,
    title: "An unsigned cart quote of B's variant with x-store-id = B: 404 from the middleware",
    call: (pair) => cartQuote(variantOf(pair.victim), { kind: 'unsigned', storeHeader: pair.victim.storeId }),
    expect: { kind: 'refused' },
    reachesGuard: false,
  },
  {
    id: 'storefront.cart-quote-swapped-store-header',
    endpoint: CART_QUOTE,
    title: 'A cart quote signed for A whose x-store-id is swapped to B: 404, the signature covers the store',
    call: (pair) =>
      cartQuote(variantOf(pair.victim), {
        kind: 'signed',
        storeId: pair.attacker.storeId,
        storeHeader: pair.victim.storeId,
      }),
    expect: { kind: 'refused' },
    reachesGuard: false,
  },
];

/** Every quote cell of the P3 storefront isolation matrix. */
export const STOREFRONT_QUOTE_CASES: readonly StorefrontIsolationCase[] = [
  ...CART_CASES,
  ...SHIPPING_CASES,
  ...SIGNING_CASES,
];
