import {
  abandonedCheckoutAnsweredSchema,
  INTAKE_API_ROUTES,
  orderQuoteMismatchSchema,
  orderQuoteUsedSchema,
  PROVINCE_CODE_MAX_LENGTH,
  publicOrderAcceptedSchema,
  publicOrderSpooledSchema,
  STOREFRONT_API_ROUTES,
  STOREFRONT_RELAY_PATHS,
  storefrontApiPath,
} from '@cod/shared';
import { isStorefrontSlug } from '../catalog/slug';
import { RELAY_STATUS } from './constants';

/** Where the catch-all store api route lives; a relay path's segments follow it. */
const STORE_API_PREFIX = '/api/store/';

/** The catch-all segments of one of the shared relay paths, e.g. `cart-quote` for `/api/store/cart-quote`. */
function relayKeyOf(path: string): string {
  return path.slice(STORE_API_PREFIX.length);
}

/** The api route behind each fixed client path of the same-origin store api. */
const FIXED_ROUTES: Readonly<Record<string, string>> = {
  products: STOREFRONT_API_ROUTES.products,
  'product/search': STOREFRONT_API_ROUTES.productSearch,
  collections: STOREFRONT_API_ROUTES.collections,
};

/** The client paths that take one slug, and the api route each one maps to. */
const SLUG_ROUTES: Readonly<Record<string, 'product' | 'pack' | 'collection'>> = {
  product: 'product',
  pack: 'pack',
  collection: 'collection',
};

/**
 * The api path behind the decoded segments of `/api/store/<segments>`, from a typed table: `products`,
 * `product/search`, `product/<slug>`, `pack/<variant id>`, `collections`, `collection/<slug>`. Every segment must be a storefront slug
 * (no `.`, `%` or `/`), and the upstream path is built from the table with the slug encoded, never by joining the
 * client path, so no input can reach another api route.
 *
 * @returns the api path, or `null` for anything outside the table
 */
export function upstreamPathOf(segments: readonly string[]): string | null {
  if (segments.length === 0 || !segments.every(isStorefrontSlug)) return null;
  const key = segments.join('/');
  if (Object.hasOwn(FIXED_ROUTES, key)) return FIXED_ROUTES[key] ?? null;
  const [head = '', slug, ...rest] = segments;
  const route = Object.hasOwn(SLUG_ROUTES, head) ? SLUG_ROUTES[head] : undefined;
  if (route === undefined || slug === undefined || rest.length > 0) return null;
  return storefrontApiPath(route, slug);
}

/** A contract an upstream answer body must match; the zod schemas of `@cod/shared` fit it. */
export interface AnswerSchema {
  safeParse(value: unknown): { readonly success: boolean; readonly data?: unknown };
}

/**
 * A POST the relay accepts: the api path it calls and what of its answers reaches the browser. Without `successes`
 * any success relays as sent; with it only the listed statuses, each re-serialized from its schema; with `noContent`
 * only an empty 204. A 409 relays only when it matches `conflict`, and a coded refusal besides 400 and 422 only when
 * its status is in `codedRefusals`.
 */
export interface PostRoute {
  readonly upstream: string;
  readonly successes?: ReadonlyMap<number, AnswerSchema>;
  readonly noContent?: true;
  readonly conflict?: AnswerSchema;
  readonly codedRefusals?: readonly number[];
  /** The request `User-Agent` replaces any client `userAgent` in the body (D4502). */
  readonly stampsUserAgent?: true;
}

/**
 * The order intake (D3402): the accepted or held 201, the spooled 202 (D3424), a stale token's 409 with its fresh
 * quote or a spent token's coded 409 (D3409), and the gate's coded 403 (D3427). The spam engine reads the request's
 * user agent from the body (D4502).
 */
const ORDER_ROUTE: PostRoute = {
  upstream: INTAKE_API_ROUTES.orders,
  successes: new Map<number, AnswerSchema>([
    [RELAY_STATUS.created, publicOrderAcceptedSchema],
    [RELAY_STATUS.accepted, publicOrderSpooledSchema],
  ]),
  conflict: orderQuoteMismatchSchema.or(orderQuoteUsedSchema),
  codedRefusals: [RELAY_STATUS.forbidden],
  stampsUserAgent: true,
};

/** The abandoned checkout (D3422): only its 200 `{ status: 'abandoned' }`, re-serialized from the contract. */
const ABANDONED_ROUTE: PostRoute = {
  upstream: INTAKE_API_ROUTES.abandoned,
  successes: new Map<number, AnswerSchema>([[RELAY_STATUS.ok, abandonedCheckoutAnsweredSchema]]),
};

/** Visitor tracking (D3417, D3423): only the api's empty 204, which carries nothing to check. */
const VISITOR_ROUTE = { noContent: true } as const;

/** The POST routes of the same-origin store api, keyed by their catch-all segments. */
const POST_ROUTES: Readonly<Record<string, PostRoute>> = {
  [relayKeyOf(STOREFRONT_RELAY_PATHS.shippingQuote)]: { upstream: STOREFRONT_API_ROUTES.shippingQuote },
  [relayKeyOf(STOREFRONT_RELAY_PATHS.cartQuote)]: { upstream: STOREFRONT_API_ROUTES.cartQuote },
  [relayKeyOf(STOREFRONT_RELAY_PATHS.orders)]: ORDER_ROUTE,
  [relayKeyOf(STOREFRONT_RELAY_PATHS.abandoned)]: ABANDONED_ROUTE,
  [relayKeyOf(STOREFRONT_RELAY_PATHS.visitorsTrack)]: { upstream: INTAKE_API_ROUTES.visitorsTrack, ...VISITOR_ROUTE },
  [relayKeyOf(STOREFRONT_RELAY_PATHS.liveBeacon)]: { upstream: INTAKE_API_ROUTES.liveBeacon, ...VISITOR_ROUTE },
  [relayKeyOf(STOREFRONT_RELAY_PATHS.clientEvents)]: { upstream: STOREFRONT_API_ROUTES.clientEvents, noContent: true },
};

/** The POST route behind the decoded segments of `/api/store/<segments>`, or `null` for anything outside the table. */
export function postRouteOf(segments: readonly string[]): PostRoute | null {
  const key = segments.join('/');
  return Object.hasOwn(POST_ROUTES, key) ? (POST_ROUTES[key] ?? null) : null;
}

/** A provinces read: the api path, and the wilaya code it names (`null` for the store's list). */
export interface ProvincesRoute {
  readonly path: string;
  readonly code: string | null;
}

/**
 * The api path behind `provinces` (the store's wilayas) or `provinces/<code>` (one wilaya with its communes), without
 * its query, which the handler builds from the host's store (D3305). The code is a slug-safe segment of at most
 * `PROVINCE_CODE_MAX_LENGTH` characters; which codes exist is the store's province list's answer, which the handler
 * checks before any by-code read.
 *
 * @returns the route, or `null` for anything else
 */
export function provincesRouteOf(segments: readonly string[]): ProvincesRoute | null {
  const [head, code, ...rest] = segments;
  if (head !== relayKeyOf(STOREFRONT_RELAY_PATHS.provinces) || rest.length > 0) return null;
  if (code === undefined) return { path: STOREFRONT_API_ROUTES.provinces, code: null };
  if (!isStorefrontSlug(code) || code.length > PROVINCE_CODE_MAX_LENGTH) return null;
  return { path: storefrontApiPath('provinceByCode', code), code };
}
