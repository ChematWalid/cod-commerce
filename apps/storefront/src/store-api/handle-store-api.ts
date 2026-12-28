import { carriesOrderLines, ORDER_BODY_LIMIT_BYTES, USER_AGENT_MAX_LENGTH } from '@cod/shared';
import type { NextRequest } from 'next/server';
import type { ResolvedStore } from '../tenancy/store-resolver';
import { clientIpOf } from './client-ip';
import { RELAY_BODY_LIMIT_BYTES, RELAY_STATUS } from './constants';
import { type ProvincesDeps, provincesAnswer } from './provinces-answer';
import { readCappedBody } from './read-capped-body';
import { emptyResponse, forwardedJsonOf, jsonResponse, postRefusalOf, relayPostAnswer } from './relay-policy';
import { forwardedQueryOf } from './store-api-query';
import { type PostRoute, postRouteOf, provincesRouteOf, upstreamPathOf } from './store-api-route';
import { errorClassOf } from '../log/client-issue';

/** What an upstream call carries besides its path. */
export interface UpstreamInit {
  readonly method?: 'POST';
  /** The JSON text to send, signed as sent. */
  readonly body?: string;
  readonly storeId: string;
  readonly clientIp?: string;
}

/**
 * What the handler reads: the store of the request's host, the api, the cached provinces read, and whether the edge
 * address is trusted.
 */
export interface StoreApiDeps extends ProvincesDeps {
  resolveStore(request: NextRequest): Promise<ResolvedStore | null>;
  fetchUpstream(path: string, init: UpstreamInit): Promise<Response>;
  trustEdgeIp(): boolean;
}

async function relay(upstream: Response): Promise<Response> {
  if (upstream.status === RELAY_STATUS.notFound) return emptyResponse(RELAY_STATUS.notFound);
  if (!upstream.ok) return emptyResponse(RELAY_STATUS.badGateway);
  return jsonResponse(upstream.status, await upstream.text());
}

function logUpstreamFailure(path: string, error: unknown): void {
  const errorClass = errorClassOf(error);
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
  if (provincesRoute !== null) {
    return await guarded(provincesRoute.path, () => provincesAnswer(request, provincesRoute, store, deps));
  }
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

/** The request `User-Agent` clipped to what a draft keeps, over any client value; none removes the client's. */
const userAgentOverride = (request: NextRequest): Record<string, string | undefined> => ({
  userAgent: request.headers.get('user-agent')?.slice(0, USER_AGENT_MAX_LENGTH),
});

/** The JSON text to forward, or the status that refuses the body: 413 past the cap, 400 when not a JSON object. */
async function relayBodyOf(
  request: NextRequest,
  route: PostRoute,
): Promise<{ ok: true; body: string } | { ok: false; status: number }> {
  const limit = carriesOrderLines(route.upstream) ? ORDER_BODY_LIMIT_BYTES : RELAY_BODY_LIMIT_BYTES;
  const read = await readCappedBody(request.body, limit);
  if (!read.ok) {
    const status = read.reason === 'too_large' ? RELAY_STATUS.payloadTooLarge : RELAY_STATUS.badRequest;
    return { ok: false, status };
  }
  const forwarded = forwardedJsonOf(read.text, route.stampsUserAgent ? userAgentOverride(request) : {});
  return forwarded.ok ? forwarded : { ok: false, status: RELAY_STATUS.badRequest };
}

/**
 * `POST /api/store/<segments>` (shipping quote, cart quote, order, and the capture routes) for the store's own pages. Before any upstream
 * call, store resolution included: a path outside the table is 404, a foreign origin 403, a query 400, a body that
 * is not JSON 415, past its route's limit 413 (read as a stream, whatever `Content-Length` says) and not a
 * JSON object 400. A client `storeId`/`businessId` is removed; the host's store is signed. The order route carries
 * the request `User-Agent` in the body, never the client's (D4502). The api's answer goes through `relayPostAnswer`.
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
  const body = await relayBodyOf(request, route);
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
  return await guarded(route.upstream, async () =>
    relayPostAnswer(await deps.fetchUpstream(route.upstream, init), route),
  );
}
