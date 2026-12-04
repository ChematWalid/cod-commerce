import type { NextRequest } from 'next/server';
import {
  CLIENT_STORE_KEYS,
  JSON_MEDIA_TYPE,
  NO_STORE,
  RELAY_STATUS,
  RELAYED_ERROR_CODE_PATTERN,
  RETRY_AFTER_MAX_SECONDS,
  RETRY_AFTER_SECONDS_PATTERN,
} from './constants';
import type { AnswerSchema, PostRoute } from './store-api-route';
import { parseJsonOrUndefined } from '../json/parse-json';

/** The `Sec-Fetch-Site` value a browser sends on a same-origin fetch. */
const SAME_ORIGIN_FETCH = 'same-origin';
/** The upstream refusals whose code reaches the browser. */
const RELAYED_REFUSALS: ReadonlySet<number> = new Set([RELAY_STATUS.badRequest, RELAY_STATUS.unprocessable]);

/** An answer with no body that no intermediary keeps. */
export function emptyResponse(status: number): Response {
  return new Response(null, { status, headers: { 'Cache-Control': NO_STORE } });
}

/** A JSON answer no intermediary keeps, with the upstream `Date` when given. */
export function jsonResponse(status: number, text: string, upstreamDate?: string | null): Response {
  const headers = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': NO_STORE });
  if (upstreamDate) headers.set('Date', upstreamDate);
  return new Response(text, { status, headers });
}

/**
 * Whether a POST comes from the store's own pages: its `Origin` is the request host over http or https, or, when a
 * browser sends no `Origin`, its fetch metadata says same-origin. Anything else, `null` origins included, is foreign.
 */
function isSameOrigin(headers: Pick<Headers, 'get'>): boolean {
  const host = headers.get('host')?.trim().toLowerCase() ?? '';
  if (host === '') return false;
  const origin = headers.get('origin');
  if (origin === null) return headers.get('sec-fetch-site') === SAME_ORIGIN_FETCH;
  const claimed = origin.trim().toLowerCase();
  return claimed === `https://${host}` || claimed === `http://${host}`;
}

function isJson(contentType: string | null): boolean {
  const mediaType = contentType?.split(';')[0]?.trim().toLowerCase();
  return mediaType === JSON_MEDIA_TYPE;
}

/**
 * Why a relay POST is refused before its body is read, or `null` to go on: a foreign origin is 403, a query string
 * 400 (a POST carries everything in its body), a body that is not JSON 415.
 */
export function postRefusalOf(request: NextRequest): number | null {
  if (!isSameOrigin(request.headers)) return RELAY_STATUS.forbidden;
  if (request.nextUrl.search !== '') return RELAY_STATUS.badRequest;
  if (!isJson(request.headers.get('content-type'))) return RELAY_STATUS.unsupportedMediaType;
  return null;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The body sent upstream: the client's JSON object without the keys that could name a store (`storeId`,
 * `businessId`), with `overrides` written over it (an `undefined` one removes the key), re-serialized. Anything but a
 * JSON object is refused. The api validates the rest.
 */
export function forwardedJsonOf(
  text: string,
  overrides: Readonly<Record<string, string | undefined>> = {},
): { readonly ok: true; readonly body: string } | { readonly ok: false } {
  const parsed = parseJsonOrUndefined(text);
  if (!isPlainObject(parsed)) return { ok: false };
  const kept = Object.entries(parsed).filter(([key]) => !CLIENT_STORE_KEYS.includes(key));
  return { ok: true, body: JSON.stringify({ ...Object.fromEntries(kept), ...overrides }) };
}

function codeOf(value: unknown): string | null {
  if (!isPlainObject(value) || typeof value['code'] !== 'string') return null;
  return RELAYED_ERROR_CODE_PATTERN.test(value['code']) ? value['code'] : null;
}

async function refusalAnswer(upstream: Response): Promise<Response> {
  const code = codeOf(parseJsonOrUndefined(await upstream.text()));
  if (code === null) return emptyResponse(RELAY_STATUS.badGateway);
  return jsonResponse(upstream.status, JSON.stringify({ code }));
}

/** The upstream body re-serialized from `schema` (unknown keys dropped), or an empty 502 when it does not match. */
async function checkedAnswer(upstream: Response, schema: AnswerSchema): Promise<Response> {
  const checked = schema.safeParse(parseJsonOrUndefined(await upstream.text()));
  if (!checked.success) return emptyResponse(RELAY_STATUS.badGateway);
  return jsonResponse(upstream.status, JSON.stringify(checked.data), upstream.headers.get('date'));
}

/** The upstream `Retry-After` when it is whole seconds within 1..`RETRY_AFTER_MAX_SECONDS`, else nothing. */
function retryAfterOf(upstream: Response): string | null {
  const value = upstream.headers.get('retry-after')?.trim() ?? '';
  if (!RETRY_AFTER_SECONDS_PATTERN.test(value)) return null;
  return Number(value) <= RETRY_AFTER_MAX_SECONDS ? value : null;
}

/** A 429 with no body; the wait the api asked for is passed on only when it is a sane number of seconds. */
function tooManyRequestsAnswer(upstream: Response): Response {
  const headers = new Headers({ 'Cache-Control': NO_STORE });
  const retryAfter = retryAfterOf(upstream);
  if (retryAfter !== null) headers.set('Retry-After', retryAfter);
  return new Response(null, { status: RELAY_STATUS.tooManyRequests, headers });
}

async function successAnswer(upstream: Response, route: PostRoute): Promise<Response> {
  if (route.noContent === true) {
    // A Response with a body cannot carry 204, so the empty answer is built here rather than relayed.
    if (upstream.status === RELAY_STATUS.noContent) return emptyResponse(RELAY_STATUS.noContent);
    // An unexpected body is never read: release it so the upstream connection is freed.
    await upstream.body?.cancel();
    return emptyResponse(RELAY_STATUS.badGateway);
  }
  if (route.successes === undefined) {
    return jsonResponse(upstream.status, await upstream.text(), upstream.headers.get('date'));
  }
  const schema = route.successes.get(upstream.status);
  return schema === undefined ? emptyResponse(RELAY_STATUS.badGateway) : await checkedAnswer(upstream, schema);
}

function isCodedRefusal(status: number, route: PostRoute): boolean {
  return RELAYED_REFUSALS.has(status) || (route.codedRefusals?.includes(status) ?? false);
}

/**
 * The browser's answer to an upstream POST answer: a success with its body and the api's `Date` (the form measures
 * token freshness against it, D3315), checked against the route's schema when it has one; a 400, 422 or a route's
 * coded refusal as `{ code }` only; a 409 only when it matches the route's conflict schema; a 429 empty, with its
 * `Retry-After` when sane; a 404 empty; anything else, or an answer off its contract, an empty 502.
 */
export async function relayPostAnswer(upstream: Response, route: PostRoute): Promise<Response> {
  const { status } = upstream;
  if (upstream.ok) return await successAnswer(upstream, route);
  if (isCodedRefusal(status, route)) return await refusalAnswer(upstream);
  if (status === RELAY_STATUS.conflict && route.conflict !== undefined) {
    return await checkedAnswer(upstream, route.conflict);
  }
  if (status === RELAY_STATUS.tooManyRequests) return tooManyRequestsAnswer(upstream);
  if (status === RELAY_STATUS.notFound) return emptyResponse(RELAY_STATUS.notFound);
  return emptyResponse(RELAY_STATUS.badGateway);
}
