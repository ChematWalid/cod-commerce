import { orderQuoteMismatchSchema } from '@cod/shared';
import type { NextRequest } from 'next/server';
import { CLIENT_STORE_KEYS, JSON_MEDIA_TYPE, NO_STORE, RELAY_STATUS, RELAYED_ERROR_CODE_PATTERN } from './constants';
import type { PostRoute } from './store-api-route';

/** The `Sec-Fetch-Site` value a browser sends on a same-origin fetch. */
const SAME_ORIGIN_FETCH = 'same-origin';
/** The upstream refusals whose code reaches the browser. */
const RELAYED_REFUSALS: ReadonlySet<number> = new Set([RELAY_STATUS.badRequest, RELAY_STATUS.unprocessable]);

/** An answer with no body that no intermediary keeps. */
export function emptyResponse(status: number): Response {
  return new Response(null, { status, headers: { 'Cache-Control': NO_STORE } });
}

function jsonResponse(status: number, text: string, upstreamDate?: string | null): Response {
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

function parsedJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch (error: unknown) {
    // A malformed body is the client's mistake, refused with 400; nothing worth logging.
    if (error instanceof SyntaxError) return undefined;
    throw error;
  }
}

/**
 * The body sent upstream: the client's JSON object without the keys that could name a store (`storeId`,
 * `businessId`), re-serialized. Anything but a JSON object is refused. The api validates the rest.
 */
export function forwardedJsonOf(text: string): { readonly ok: true; readonly body: string } | { readonly ok: false } {
  const parsed = parsedJson(text);
  if (!isPlainObject(parsed)) return { ok: false };
  const kept = Object.entries(parsed).filter(([key]) => !CLIENT_STORE_KEYS.includes(key));
  return { ok: true, body: JSON.stringify(Object.fromEntries(kept)) };
}

function codeOf(value: unknown): string | null {
  if (!isPlainObject(value) || typeof value['code'] !== 'string') return null;
  return RELAYED_ERROR_CODE_PATTERN.test(value['code']) ? value['code'] : null;
}

async function refusalAnswer(upstream: Response): Promise<Response> {
  const code = codeOf(parsedJson(await upstream.text()));
  if (code === null) return emptyResponse(RELAY_STATUS.badGateway);
  return jsonResponse(upstream.status, JSON.stringify({ code }));
}

async function quoteMismatchAnswer(upstream: Response): Promise<Response> {
  const mismatch = orderQuoteMismatchSchema.safeParse(parsedJson(await upstream.text()));
  if (!mismatch.success) return emptyResponse(RELAY_STATUS.badGateway);
  return jsonResponse(RELAY_STATUS.conflict, JSON.stringify(mismatch.data));
}

/**
 * The browser's answer to an upstream POST answer: a success with its body and the api's `Date` (the form measures
 * token freshness against it, D3315); a 400 or 422 as `{ code }` only; on the order route a 409 as the validated
 * quote mismatch; a 404 empty; anything else, or a refusal without a usable code, an empty 502.
 */
export async function relayPostAnswer(upstream: Response, route: PostRoute): Promise<Response> {
  if (upstream.ok) return jsonResponse(upstream.status, await upstream.text(), upstream.headers.get('date'));
  if (RELAYED_REFUSALS.has(upstream.status)) return await refusalAnswer(upstream);
  if (upstream.status === RELAY_STATUS.conflict && route.conflictCarriesQuote)
    return await quoteMismatchAnswer(upstream);
  if (upstream.status === RELAY_STATUS.notFound) return emptyResponse(RELAY_STATUS.notFound);
  return emptyResponse(RELAY_STATUS.badGateway);
}
