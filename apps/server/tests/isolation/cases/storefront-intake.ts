import { randomUUID } from 'node:crypto';
import { ALGER, ALGER_CENTRE } from '../delivery-pricing-operations';
import { UNKNOWN_CORE_ID } from './storefront-quote';
import type {
  StorefrontCall,
  StorefrontExpectation,
  StorefrontIsolationCase,
  StorefrontPair,
  StorefrontSigning,
} from './storefront-types';

/**
 * The P3 isolation cells of the order submit (P3.S4a, D3401): `POST /store/orders` places an order in the store the
 * internal signature covers, never one the body or a header names. Every submit carries a token no store signed, so
 * intake refuses it at verification with a 409 and a fresh quote of the cart, and writes nothing: the cells read that
 * quote. A variant of another business or of the caller's own sibling store gets exactly the answer of an id no store
 * holds. Each cell runs from A against B and from B against A. S4b adds the abandoned-checkout, visitor and live
 * beacon routes.
 */

const ORDERS = 'POST /store/orders';
const ORDERS_PATH = '/store/orders';
/** A token's refusal answers 409 `QUOTE_MISMATCH` with a fresh quote (D3315). */
const MISMATCH_STATUS = 409;
/** Well-formed for the draft contract, signed by no store: verification refuses it before any write. */
const UNSIGNED_QUOTE_TOKEN = 'synthetic-unsigned-quote-token';
/** Synthetic buyer mobile. */
const BUYER_PHONE = '0555000777';

const signedFor = (storeId: string): StorefrontSigning => ({ kind: 'signed', storeId });

/**
 * A draft of one unit of `variantId`, home delivery to Alger-Centre, with `extra` keys beside the contract's. Each draft
 * has a new device, so no cell runs into the intake's per-device bucket.
 */
const draftOf = (variantId: string, extra: Readonly<Record<string, unknown>> = {}): Record<string, unknown> => ({
  quoteToken: UNSIGNED_QUOTE_TOKEN,
  stopdesk: false,
  codes: [],
  deviceId: randomUUID(),
  pageMs: 15_000,
  formMs: 9_000,
  overweightFeeShown: 0,
  orderClient: { name: 'Isolation Buyer', phone: BUYER_PHONE, provinceCode: ALGER, townOns: String(ALGER_CENTRE) },
  orderItems: [{ variantId, quantity: 1 }],
  ...extra,
});

/** A submit of one unit of `variantId`, sent as `signing`. */
const submitOf = (
  variantId: string,
  signing: StorefrontSigning,
  extra: Readonly<Record<string, unknown>> = {},
): StorefrontCall => ({ path: ORDERS_PATH, method: 'POST', body: draftOf(variantId, extra), signing });

type StoreOf = (pair: StorefrontPair) => string;

const attackerStore: StoreOf = (pair) => pair.attacker.storeId;
const siblingStore: StoreOf = (pair) => pair.attacker.siblingStoreId;

/** The 409 a submit of an unknown variant signed for the same store gets; the sent id may come back in its place. */
function matchesUnknown(sent: (pair: StorefrontPair) => string, store: StoreOf): StorefrontExpectation {
  return {
    kind: 'matches',
    status: MISMATCH_STATUS,
    control: (pair) => submitOf(UNKNOWN_CORE_ID, signedFor(store(pair))),
    echoes: (pair) => [[sent(pair), UNKNOWN_CORE_ID]],
  };
}

/** Submits as the signed store: its own variant priced there, a foreign one answered as unknown. */
const STORE_CASES: readonly StorefrontIsolationCase[] = [
  {
    id: 'storefront.orders-body-store-ignored',
    endpoint: ORDERS,
    title: "A's signed submit naming B's store and business in its body is quoted in A's store, B's ids unread",
    call: (pair) =>
      submitOf(pair.attacker.variantId, signedFor(attackerStore(pair)), {
        storeId: pair.victim.storeId,
        businessId: pair.victim.businessId,
      }),
    expect: {
      kind: 'answers',
      status: MISMATCH_STATUS,
      shows: (pair) => ['"code":"QUOTE_MISMATCH"', '"available":true', `"variantId":"${pair.attacker.variantId}"`],
      hides: (pair) => [`"${pair.victim.variantId}"`, pair.victim.storeId, pair.victim.businessId],
    },
    reachesGuard: true,
  },
  {
    id: 'storefront.orders-victim-variant',
    endpoint: ORDERS,
    title: "A's signed submit of B's variant answers as an unknown variant: unavailable, no price of B's",
    call: (pair) => submitOf(pair.victim.variantId, signedFor(attackerStore(pair))),
    expect: matchesUnknown((pair) => pair.victim.variantId, attackerStore),
    reachesGuard: true,
  },
  {
    id: 'storefront.orders-sibling-store',
    endpoint: ORDERS,
    title: "A submit signed for A's second store of A's first store's variant answers as an unknown variant",
    call: (pair) => submitOf(pair.attacker.variantId, signedFor(siblingStore(pair))),
    expect: matchesUnknown((pair) => pair.attacker.variantId, siblingStore),
    reachesGuard: true,
  },
];

/** Submits whose store comes from anything but the signature: refused before the store guard (D111). */
const SIGNING_CASES: readonly StorefrontIsolationCase[] = [
  {
    id: 'storefront.orders-unsigned-store-header',
    endpoint: ORDERS,
    title: "An unsigned submit of B's variant with x-store-id = B: 404 from the middleware",
    call: (pair) => submitOf(pair.victim.variantId, { kind: 'unsigned', storeHeader: pair.victim.storeId }),
    expect: { kind: 'refused' },
    reachesGuard: false,
  },
  {
    id: 'storefront.orders-swapped-store-header',
    endpoint: ORDERS,
    title: 'A submit signed for A whose x-store-id is swapped to B: 404, the signature covers the store',
    call: (pair) =>
      submitOf(pair.victim.variantId, {
        kind: 'signed',
        storeId: pair.attacker.storeId,
        storeHeader: pair.victim.storeId,
      }),
    expect: { kind: 'refused' },
    reachesGuard: false,
  },
];

/** Every order-submit cell of the P3 storefront isolation matrix. */
export const STOREFRONT_INTAKE_CASES: readonly StorefrontIsolationCase[] = [...STORE_CASES, ...SIGNING_CASES];
