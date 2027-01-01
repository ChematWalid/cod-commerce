import { STOREFRONT_QUOTE_CASES } from './storefront-quote';
import type {
  StorefrontExpectation,
  StorefrontIsolationCase,
  StorefrontPair,
  StorefrontSigning,
} from './storefront-types';

/**
 * The P3 isolation cells of the storefront API (P3.S2, D3201): `/store/*` serves the store the internal signature
 * covers (D111), never one a client names. Each cell runs from A against B and from B against A. The quote cells
 * (P3.S3) are in `storefront-quote.ts`.
 */

const REFUSED: StorefrontExpectation = { kind: 'refused' };
const asAttacker = (pair: StorefrontPair): StorefrontSigning => ({ kind: 'signed', storeId: pair.attacker.storeId });
const PRODUCTS = 'GET /store/products';
const productPath = (slug: string): string => `/store/product/${encodeURIComponent(slug)}`;
const collectionPath = (slug: string): string => `/store/collection/${encodeURIComponent(slug)}`;

/** Cells that read through each route as the signed attacker store. */
const ROUTE_CASES: readonly StorefrontIsolationCase[] = [
  {
    id: 'storefront.products-own',
    endpoint: PRODUCTS,
    title: "A's signed list holds A's products and none of B's",
    call: (pair) => ({ path: '/store/products?take=50', signing: asAttacker(pair) }),
    expect: { kind: 'answers', shows: (pair) => pair.attacker.names, hides: (pair) => pair.victim.names },
    reachesGuard: true,
  },
  {
    id: 'storefront.products-victim-collection',
    endpoint: PRODUCTS,
    title: "A's signed list filtered by B's collection slug: 404, empty body",
    call: (pair) => ({
      path: `/store/products?collection=${encodeURIComponent(pair.victim.collectionSlug)}`,
      signing: asAttacker(pair),
    }),
    expect: REFUSED,
    reachesGuard: true,
  },
  {
    id: 'storefront.products-own-collection',
    endpoint: PRODUCTS,
    title: "A's signed list filtered by A's collection slug holds A's product and none of B's",
    call: (pair) => ({
      path: `/store/products?collection=${encodeURIComponent(pair.attacker.collectionSlug)}&take=50`,
      signing: asAttacker(pair),
    }),
    expect: { kind: 'answers', shows: (pair) => [pair.attacker.productName], hides: (pair) => pair.victim.names },
    reachesGuard: true,
  },
  {
    id: 'storefront.search-own-term',
    endpoint: 'GET /store/product/search',
    title: "A's signed search for a word of A's product finds it and none of B's products",
    call: (pair) => ({
      path: `/store/product/search?q=${encodeURIComponent(pair.attacker.searchTerm)}`,
      signing: asAttacker(pair),
    }),
    expect: { kind: 'answers', shows: (pair) => [pair.attacker.productName], hides: (pair) => pair.victim.names },
    reachesGuard: true,
  },
  {
    id: 'storefront.search-victim-term',
    endpoint: 'GET /store/product/search',
    title: "A's signed search for a word of B's product never answers B's products",
    call: (pair) => ({
      path: `/store/product/search?q=${encodeURIComponent(pair.victim.searchTerm)}`,
      signing: asAttacker(pair),
    }),
    expect: { kind: 'answers', shows: () => [], hides: (pair) => pair.victim.names },
    reachesGuard: true,
  },
  {
    id: 'storefront.product-own-slug',
    endpoint: 'GET /store/product/:slug',
    title: "A's signed product page of A's slug answers A's product",
    call: (pair) => ({ path: productPath(pair.attacker.productSlug), signing: asAttacker(pair) }),
    expect: { kind: 'answers', shows: (pair) => [pair.attacker.productName], hides: (pair) => pair.victim.names },
    reachesGuard: true,
  },
  {
    id: 'storefront.product-victim-slug',
    endpoint: 'GET /store/product/:slug',
    title: "A's signed product page of B's slug: 404, empty body",
    call: (pair) => ({ path: productPath(pair.victim.productSlug), signing: asAttacker(pair) }),
    expect: REFUSED,
    reachesGuard: true,
  },
  {
    id: 'storefront.pack-victim-variant',
    endpoint: 'GET /store/pack/:variantId',
    title: "A's signed read of the pack of B's variant: 404, empty body",
    call: (pair) => ({ path: `/store/pack/${pair.victim.variantId}`, signing: asAttacker(pair) }),
    expect: REFUSED,
    reachesGuard: true,
  },
  {
    id: 'storefront.collections-own',
    endpoint: 'GET /store/collections',
    title: "A's signed collection list holds A's collection and not B's",
    call: (pair) => ({ path: '/store/collections', signing: asAttacker(pair) }),
    expect: {
      kind: 'answers',
      shows: (pair) => [pair.attacker.collectionSlug],
      hides: (pair) => [pair.victim.collectionSlug],
    },
    reachesGuard: true,
  },
  {
    id: 'storefront.collection-own-slug',
    endpoint: 'GET /store/collection/:slug',
    title: "A's signed collection page of A's slug answers A's collection with A's product and none of B's",
    call: (pair) => ({ path: `${collectionPath(pair.attacker.collectionSlug)}?take=50`, signing: asAttacker(pair) }),
    expect: {
      kind: 'answers',
      shows: (pair) => [pair.attacker.collectionSlug, pair.attacker.productName],
      hides: (pair) => pair.victim.names,
    },
    reachesGuard: true,
  },
  {
    id: 'storefront.collection-victim-slug',
    endpoint: 'GET /store/collection/:slug',
    title: "A's signed collection page of B's slug: 404, empty body",
    call: (pair) => ({ path: collectionPath(pair.victim.collectionSlug), signing: asAttacker(pair) }),
    expect: REFUSED,
    reachesGuard: true,
  },
];

/** The browser failure report (#554) reads and stores nothing: it answers the signed store an empty 204. */
const REPORT_CASES: readonly StorefrontIsolationCase[] = [
  {
    id: 'storefront.client-event',
    endpoint: 'POST /store/client-events',
    title: "A's signed failure report answers an empty 204 and nothing of B",
    call: (pair) => ({
      path: '/store/client-events',
      method: 'POST',
      body: { event: 'order_failed' },
      signing: asAttacker(pair),
    }),
    expect: { kind: 'answers', status: 204, shows: () => [], hides: (pair) => pair.victim.names },
    reachesGuard: true,
  },
];

/** Cells where the store comes from anything but the signature (D111, D3201). */
const SIGNING_CASES: readonly StorefrontIsolationCase[] = [
  {
    id: 'storefront.unsigned-store-header',
    endpoint: PRODUCTS,
    title: 'An unsigned list with x-store-id = B: 404 from the middleware, never reaching the store guard',
    call: (pair) => ({ path: '/store/products', signing: { kind: 'unsigned', storeHeader: pair.victim.storeId } }),
    expect: REFUSED,
    reachesGuard: false,
  },
  {
    id: 'storefront.store-header-beside-storeless-signature',
    endpoint: PRODUCTS,
    title: 'A list signed for no store with x-store-id = B added: 404, the signature does not cover it',
    call: (pair) => ({ path: '/store/products', signing: { kind: 'signed', storeHeader: pair.victim.storeId } }),
    expect: REFUSED,
    reachesGuard: false,
  },
  {
    id: 'storefront.swapped-store-header',
    endpoint: PRODUCTS,
    title: 'A list signed for A whose x-store-id is swapped to B: 404, the signature covers the store',
    call: (pair) => ({
      path: '/store/products',
      signing: { kind: 'signed', storeId: pair.attacker.storeId, storeHeader: pair.victim.storeId },
    }),
    expect: REFUSED,
    reachesGuard: false,
  },
  {
    id: 'storefront.signed-without-store',
    endpoint: PRODUCTS,
    title: 'A list signed for no store: the store guard answers 404, empty body',
    call: () => ({ path: '/store/products', signing: { kind: 'signed' } }),
    expect: REFUSED,
    reachesGuard: true,
  },
  {
    id: 'storefront.signed-for-victim-store',
    endpoint: PRODUCTS,
    title:
      "A list signed for B's store with the shared kid answers B's products and none of A's: the signed store wins",
    call: (pair) => ({ path: '/store/products?take=50', signing: { kind: 'signed', storeId: pair.victim.storeId } }),
    expect: { kind: 'answers', shows: (pair) => pair.victim.names, hides: (pair) => pair.attacker.names },
    reachesGuard: true,
  },
];

/** Every cell of the P3 storefront isolation matrix. */
export const STOREFRONT_ISOLATION_CASES: readonly StorefrontIsolationCase[] = [
  ...ROUTE_CASES,
  ...REPORT_CASES,
  ...SIGNING_CASES,
  ...STOREFRONT_QUOTE_CASES,
];
