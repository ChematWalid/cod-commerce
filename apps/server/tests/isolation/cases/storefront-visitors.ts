import { randomUUID } from 'node:crypto';
import type { StorefrontCall, StorefrontIsolationCase, StorefrontPair, StorefrontSigning } from './storefront-types';

/**
 * The P3 isolation cells of visitor tracking (P3.S4b, D3417): `POST /store/visitors/track` and `POST /store/live/beacon`
 * count a device in the store the internal signature covers, never one the body or a header names. The answer is an
 * empty 204, so the body-ids cell reads that it names none of the victim's ids; the flushed rows are checked to carry
 * the attacker's business by `visitors.int.test.ts`, and the live counts by the intake isolation file. Each cell runs
 * from A against B and from B against A.
 */

/** Both routes answer an empty 204 (D3475). */
const RECORDED_STATUS = 204;

/** One visitor route: its matrix endpoint, its path and a body with a new device. */
interface VisitorRoute {
  readonly endpoint: string;
  readonly path: string;
  readonly body: () => Record<string, unknown>;
}

const ROUTES: readonly VisitorRoute[] = [
  {
    endpoint: 'POST /store/visitors/track',
    path: '/store/visitors/track',
    body: () => ({ deviceId: randomUUID(), path: '/', attribution: { utmSource: 'isolation' } }),
  },
  {
    endpoint: 'POST /store/live/beacon',
    path: '/store/live/beacon',
    body: () => ({ deviceId: randomUUID(), path: '/' }),
  },
];

const callOf = (
  route: VisitorRoute,
  signing: StorefrontSigning,
  extra: Readonly<Record<string, unknown>> = {},
): StorefrontCall => ({ path: route.path, method: 'POST', body: { ...route.body(), ...extra }, signing });

const victimIds = (pair: StorefrontPair): string[] => [pair.victim.storeId, pair.victim.businessId];

/** The three cells of one route: body ids ignored, an unsigned store header, a swapped one. */
const casesOf = (route: VisitorRoute, name: string): StorefrontIsolationCase[] => [
  {
    id: `storefront.${name}-body-store-ignored`,
    endpoint: route.endpoint,
    title: `A's signed ${name} naming B's store and business in its body is counted in A's store`,
    call: (pair) =>
      callOf(
        route,
        { kind: 'signed', storeId: pair.attacker.storeId },
        { storeId: pair.victim.storeId, businessId: pair.victim.businessId },
      ),
    expect: { kind: 'answers', status: RECORDED_STATUS, shows: () => [], hides: victimIds },
    reachesGuard: true,
  },
  {
    id: `storefront.${name}-unsigned-store-header`,
    endpoint: route.endpoint,
    title: `An unsigned ${name} with x-store-id = B: 404 from the middleware`,
    call: (pair) => callOf(route, { kind: 'unsigned', storeHeader: pair.victim.storeId }),
    expect: { kind: 'refused' },
    reachesGuard: false,
  },
  {
    id: `storefront.${name}-swapped-store-header`,
    endpoint: route.endpoint,
    title: `A ${name} signed for A whose x-store-id is swapped to B: 404, the signature covers the store`,
    call: (pair) => callOf(route, { kind: 'signed', storeId: pair.attacker.storeId, storeHeader: pair.victim.storeId }),
    expect: { kind: 'refused' },
    reachesGuard: false,
  },
];

/** Every visitor-tracking cell of the P3 storefront isolation matrix. */
export const STOREFRONT_VISITOR_CASES: readonly StorefrontIsolationCase[] = [
  ...casesOf(ROUTES[0] as VisitorRoute, 'visitors-track'),
  ...casesOf(ROUTES[1] as VisitorRoute, 'live-beacon'),
];
