import { STOREFRONT_API_ROUTES } from '@cod/shared';
import type { NextRequest } from 'next/server';
import type { OrderSubmitMode } from '../config/order-submit-env';
import type { ResolvedStore } from '../tenancy/store-resolver';
import { clientIpOf } from './client-ip';
import { NO_STORE, RELAY_BODY_LIMIT_BYTES, RELAY_STATUS } from './constants';
import { provinceCodesOf } from './province-codes';
import type { CachedUpstreamAnswer } from './provinces-cache';
import { readCappedBody } from './read-capped-body';
import { emptyResponse, forwardedJsonOf, postRefusalOf, relayPostAnswer } from './relay-policy';
import { forwardedQueryOf, STORE_ID_PARAM } from './store-api-query';
import { type PostRoute, postRouteOf, type ProvincesRoute, provincesRouteOf, upstreamPathOf } from './store-api-route';

/** What an upstream call carries besides its path. */
export interface UpstreamInit {
  readonly method?: 'POST';
  /** The JSON text to send, signed as sent. */
  readonly body?: string;
  readonly storeId: string;
  readonly clientIp?: string;
}

/**
 * What the handler reads: the store of the request's host, the api, the cached provinces read, whether the edge
 * address is trusted, and where an order draft goes (D3309).
 */
export interface StoreApiDeps {
  resolveStore(request: NextRequest): Promise<ResolvedStore | null>;
  fetchUpstream(path: string, init: UpstreamInit): Promise<Response>;
  loadProvinces(storeId: string, path: string): Promise<CachedUpstreamAnswer>;
  trustEdgeIp(): boolean;
  /** Read on each order; throws for a mock outside development and test, which the handler answers 502. */
  orderSubmitMode(): OrderSubmitMode;
  /** The local order mock, answering like the api's intake would. */
  mockOrderIntake(init: UpstreamInit): Promise<Response>;
}

function jsonAnswer(status: number, body: string): Response {
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': NO_STORE },
  });
}

async function relay(upstream: Response): Promise<Response> {
  if (upstream.status === RELAY_STATUS.notFound) return emptyResponse(RELAY_STATUS.notFound);
  if (!upstream.ok) return emptyResponse(RELAY_STATUS.badGateway);
  return jsonAnswer(upstream.status, await upstream.text());
}

function logUpstreamFailure(path: string, error: unknown): void {
  const errorClass = error instanceof Error ? error.name : typeof error;
  console.error(JSON.stringify({ level: 'error', event: 'storefront.store_api.upstream_failed', path, errorClass }));
}

/** The store of the request's host, or `failed` (logged) when the api could not say: the resolver is upstream too. */
async function resolvedStoreOf(request: NextRequest, deps: StoreApiDeps): Promise<ResolvedStore | null | 'failed'> {
  try {
    return await deps.resolveStore(request);
  } catch (error) {
    logUpstreamFailure('resolve', error);
    return 'failed';
  }
}

/** Runs one upstream exchange; a thrown failure is logged and answered as an empty 502, never the api's text. */
async function guarded(path: string, exchange: () => Promise<Response>): Promise<Response> {
  try {
    return await exchange();
  } catch (error) {
    logUpstreamFailure(path, error);
    return emptyResponse(RELAY_STATUS.badGateway);
  }
}

/** The host's store, or the answer that ends the call: 404 for an unknown host, 502 when it cannot be resolved. */
async function storeOrAnswer(request: NextRequest, deps: StoreApiDeps): Promise<ResolvedStore | Response> {
  const store = await resolvedStoreOf(request, deps);
  if (store === 'failed') return emptyResponse(RELAY_STATUS.badGateway);
  return store ?? emptyResponse(RELAY_STATUS.notFound);
}

/**
 * Whether the store's cached province list holds `code`. A by-code read is cached per code, so asking only for listed
 * codes keeps a flood of made-up codes on one cached list read instead of one signed api call each (D3314).
 *
 * @throws ProvinceListShapeError when the cached list is not a province list
 */
async function storeListsProvince(storeId: string, code: string, query: string, deps: StoreApiDeps): Promise<boolean> {
  const list = await deps.loadProvinces(storeId, `${STOREFRONT_API_ROUTES.provinces}?${query}`);
  if (list.status === RELAY_STATUS.notFound) return false;
  return provinceCodesOf(list.body).has(code);
}

/**
 * `provinces*` through the per-store cache; the query is only the host's store, which the api checks (D3305). A code
 * outside the store's list is 404 with no by-code read.
 */
async function provincesAnswer(
  request: NextRequest,
  route: ProvincesRoute,
  store: ResolvedStore,
  deps: StoreApiDeps,
): Promise<Response> {
  const claimed = request.nextUrl.searchParams.get(STORE_ID_PARAM);
  if (claimed !== null && claimed !== store.storeId) return emptyResponse(RELAY_STATUS.badRequest);
  const query = new URLSearchParams({ [STORE_ID_PARAM]: store.storeId }).toString();
  return await guarded(route.path, async () => {
    if (route.code !== null && !(await storeListsProvince(store.storeId, route.code, query, deps))) {
      return emptyResponse(RELAY_STATUS.notFound);
    }
    const answer = await deps.loadProvinces(store.storeId, `${route.path}?${query}`);
    return answer.status === RELAY_STATUS.notFound
      ? emptyResponse(answer.status)
      : jsonAnswer(answer.status, answer.body);
  });
}

/**
 * `GET /api/store/<segments>` for the store's own pages: the store comes from the request `Host` through the same
 * resolver as the proxy, the upstream path from a typed table, the query from an allow-list. A path outside the
 * table or an unknown host is 404, a `storeId` of another store 400, all with an empty body and no upstream call;
 * an upstream failure, store resolution included, is 502 with an empty body, never the api's error text. Province
 * reads go through the per-store cache, and a wilaya only when the store's cached list holds its code (D3314).
 */
export async function handleStoreApiRequest(
  request: NextRequest,
  segments: readonly string[],
  deps: StoreApiDeps,
): Promise<Response> {
  const provincesRoute = provincesRouteOf(segments);
  const path = provincesRoute?.path ?? upstreamPathOf(segments);
  if (path === null) return emptyResponse(RELAY_STATUS.notFound);
  const store = await storeOrAnswer(request, deps);
  if (store instanceof Response) return store;
  if (provincesRoute !== null) return await provincesAnswer(request, provincesRoute, store, deps);
  const forwarded = forwardedQueryOf(request.nextUrl.searchParams, store.storeId);
  if (!forwarded.ok) return emptyResponse(RELAY_STATUS.badRequest);
  const upstreamPath = forwarded.query === '' ? path : `${path}?${forwarded.query}`;
  const clientIp = clientIpOf(request.headers, deps.trustEdgeIp());
  return await guarded(path, async () =>
    relay(
      await deps.fetchUpstream(upstreamPath, { storeId: store.storeId, ...(clientIp !== undefined && { clientIp }) }),
    ),
  );
}

/** The JSON text to forward, or the status that refuses the body: 413 past the cap, 400 when not a JSON object. */
async function relayBodyOf(request: NextRequest): Promise<{ ok: true; body: string } | { ok: false; status: number }> {
  const read = await readCappedBody(request.body, RELAY_BODY_LIMIT_BYTES);
  if (!read.ok) {
    const status = read.reason === 'too_large' ? RELAY_STATUS.payloadTooLarge : RELAY_STATUS.badRequest;
    return { ok: false, status };
  }
  const forwarded = forwardedJsonOf(read.text);
  return forwarded.ok ? forwarded : { ok: false, status: RELAY_STATUS.badRequest };
}

/** The api's answer to a relayed POST; an order goes to the local mock instead when the mode says so (D3309). */
async function postExchange(route: PostRoute, init: UpstreamInit, deps: StoreApiDeps): Promise<Response> {
  if (route.orderIntake && deps.orderSubmitMode() === 'mock') return await deps.mockOrderIntake(init);
  return await deps.fetchUpstream(route.upstream, init);
}

/**
 * `POST /api/store/<segments>` (shipping quote, cart quote, order) for the store's own pages. Before any upstream
 * call, store resolution included: a path outside the table is 404, a foreign origin 403, a query 400, a body that
 * is not JSON 415, past `RELAY_BODY_LIMIT_BYTES` 413 (read as a stream, whatever `Content-Length` says) and not a
 * JSON object 400. A client `storeId`/`businessId` is removed; the host's store is signed. The api's answer, or the
 * local order mock's in mock mode, goes through `relayPostAnswer`.
 */
export async function handleStoreApiPost(
  request: NextRequest,
  segments: readonly string[],
  deps: StoreApiDeps,
): Promise<Response> {
  const route = postRouteOf(segments);
  if (route === null) return emptyResponse(RELAY_STATUS.notFound);
  const refusal = postRefusalOf(request);
  if (refusal !== null) return emptyResponse(refusal);
  const body = await relayBodyOf(request);
  if (!body.ok) return emptyResponse(body.status);
  const store = await storeOrAnswer(request, deps);
  if (store instanceof Response) return store;
  const clientIp = clientIpOf(request.headers, deps.trustEdgeIp());
  const init: UpstreamInit = {
    method: 'POST',
    body: body.body,
    storeId: store.storeId,
    ...(clientIp !== undefined && { clientIp }),
  };
  return await guarded(route.upstream, async () => relayPostAnswer(await postExchange(route, init, deps), route));
}
