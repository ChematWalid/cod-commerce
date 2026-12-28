import { MAX_ORDER_UNITS, MAX_QUOTE_LINES, MAX_QUOTE_TOKEN_LENGTH, ORDER_BODY_LIMIT_BYTES } from '@cod/shared';
import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';
import { RELAY_BODY_LIMIT_BYTES } from '../../src/store-api/constants';
import { handleStoreApiPost, type StoreApiDeps } from '../../src/store-api/handle-store-api';
import type { NormalizedHost } from '../../src/tenancy/host';
import type { ResolvedStore } from '../../src/tenancy/store-resolver';
import { acceptedOrderFixture, publicQuoteFixture } from '../support/storefront-fixtures';

const HOST = 'a.localhost';
const STORE_A: ResolvedStore = {
  storeId: '1001',
  businessId: '1',
  name: 'Store A',
  logo: null,
  defaultLocale: 'ar',
  primaryHost: HOST as NormalizedHost,
  status: 'active',
};
const SAME_ORIGIN = { origin: `http://${HOST}`, 'content-type': 'application/json' };
const LINES = [{ variantId: '6001', quantity: 2 }];

function depsWith(
  upstream: () => Promise<Response> = () => Promise.resolve(Response.json({ total: 1 })),
  overrides: Partial<StoreApiDeps> = {},
) {
  const fetchUpstream = vi.fn<StoreApiDeps['fetchUpstream']>(upstream);
  const resolveStore = vi.fn<StoreApiDeps['resolveStore']>(() => Promise.resolve(STORE_A));
  const loadProvinces = vi.fn<StoreApiDeps['loadProvinces']>();
  const deps: StoreApiDeps = {
    fetchUpstream,
    resolveStore,
    loadProvinces,
    trustEdgeIp: () => false,
    ...overrides,
  };
  return { deps, fetchUpstream, resolveStore };
}

/** A POST on host A to `/api/store/<path>`; `body` is sent as given. */
function postCall(
  path: string,
  body: BodyInit,
  headers: Record<string, string> = SAME_ORIGIN,
): { request: NextRequest; segments: string[] } {
  const request = new NextRequest(`http://${HOST}:3001/api/store/${path}`, {
    method: 'POST',
    headers: { host: HOST, ...headers },
    body,
    duplex: 'half',
  });
  return { request, segments: request.nextUrl.pathname.slice('/api/store/'.length).split('/') };
}

/** A body sent in chunks, without a `Content-Length`. */
function chunkedBody(totalBytes: number, chunkBytes: number): ReadableStream<Uint8Array> {
  let sent = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent >= totalBytes) {
        controller.close();
        return;
      }
      sent += chunkBytes;
      controller.enqueue(new TextEncoder().encode('x'.repeat(chunkBytes)));
    },
  });
}

/** A POST the relay refuses; fields left out take the valid default. */
interface RefusedPost {
  readonly name: string;
  readonly status: number;
  readonly path?: string;
  readonly body?: string;
  readonly headers?: Record<string, string>;
}

describe('same-origin store api POST', () => {
  it.each<RefusedPost>([
    { name: 'a foreign origin', status: 403, headers: { ...SAME_ORIGIN, origin: 'https://evil.example' } },
    {
      name: 'a cross-site fetch without origin',
      status: 403,
      headers: { 'content-type': 'application/json', 'sec-fetch-site': 'cross-site' },
    },
    { name: 'a query string', status: 400, path: 'cart-quote?x=1' },
    { name: 'a text/plain body', status: 415, headers: { ...SAME_ORIGIN, 'content-type': 'text/plain' } },
    { name: 'malformed JSON', status: 400, body: '{"lines":' },
    { name: 'a path outside the table', status: 404, path: 'products' },
  ])('refuses $name with $status and an empty body, before any upstream call', async (refused) => {
    // Arrange
    const { deps, fetchUpstream, resolveStore } = depsWith();
    const { request, segments } = postCall(refused.path ?? 'cart-quote', refused.body ?? '{}', refused.headers);
    // Act
    const response = await handleStoreApiPost(request, segments, deps);
    // Assert
    expect([response.status, await response.text()]).toEqual([refused.status, '']);
    expect(fetchUpstream).not.toHaveBeenCalled();
    expect(resolveStore).not.toHaveBeenCalled();
  });

  it('forwards the largest cart of packs with its token: as many variants as an order has units', async () => {
    // Arrange
    const { deps, fetchUpstream } = depsWith();
    const contents = Array.from({ length: MAX_ORDER_UNITS / MAX_QUOTE_LINES - 1 }, (_, index) => ({
      variantId: String(2_147_483_600 + index),
      quantity: 1,
    }));
    const orderItems = Array.from({ length: MAX_QUOTE_LINES }, () => ({
      variantId: '2147483647',
      quantity: 1,
      contents,
    }));
    const body = JSON.stringify({ quoteToken: 'q'.repeat(MAX_QUOTE_TOKEN_LENGTH), orderItems });
    const { request, segments } = postCall('orders', body);
    // Act
    await handleStoreApiPost(request, segments, deps);
    // Assert
    expect(fetchUpstream).toHaveBeenCalledOnce();
  });

  it.each([
    ['cart-quote', ORDER_BODY_LIMIT_BYTES],
    ['live/beacon', RELAY_BODY_LIMIT_BYTES],
  ])('forwards a %s body of its limit and refuses one byte more with 413', async (path, limit) => {
    // Arrange
    const bodyOf = (bytes: number) => JSON.stringify({ pad: 'x'.repeat(bytes - '{"pad":""}'.length) });
    const [fits, over] = [depsWith(), depsWith()];
    const send = (body: string, deps: StoreApiDeps) => {
      const { request, segments } = postCall(path, body);
      return handleStoreApiPost(request, segments, deps);
    };
    // Act
    await send(bodyOf(limit), fits.deps);
    const refused = await send(bodyOf(limit + 1), over.deps);
    // Assert
    expect(fits.fetchUpstream).toHaveBeenCalledOnce();
    expect(refused.status).toBe(413);
    expect(over.fetchUpstream).not.toHaveBeenCalled();
  });

  it('refuses a chunked body over the limit without Content-Length with 413', async () => {
    // Arrange
    const { deps, fetchUpstream } = depsWith();
    const { request, segments } = postCall('cart-quote', chunkedBody(ORDER_BODY_LIMIT_BYTES + 4096, 4096));
    // Act
    const response = await handleStoreApiPost(request, segments, deps);
    // Assert
    expect(response.status).toBe(413);
    expect(fetchUpstream).not.toHaveBeenCalled();
  });

  it("forwards the body without a client storeId and signs the host's store", async () => {
    // Arrange
    const { deps, fetchUpstream } = depsWith();
    const { request, segments } = postCall('cart-quote', JSON.stringify({ storeId: '2002', lines: LINES }));
    // Act
    const response = await handleStoreApiPost(request, segments, deps);
    // Assert
    expect(response.status).toBe(200);
    expect(fetchUpstream).toHaveBeenCalledWith('/store/cart-quote', {
      method: 'POST',
      body: JSON.stringify({ lines: LINES }),
      storeId: STORE_A.storeId,
    });
  });

  it('routes the shipping quote, the order and the capture relays to their api paths', async () => {
    // Arrange
    const { deps, fetchUpstream } = depsWith();
    const paths = ['shipping-quote', 'orders', 'abandoned-checkouts', 'visitors/track', 'live/beacon'];
    // Act
    for (const path of paths) {
      const call = postCall(path, '{}');
      await handleStoreApiPost(call.request, call.segments, deps);
    }
    // Assert
    expect(fetchUpstream.mock.calls.map(([path]) => path)).toEqual([
      '/store/shipping-quote',
      '/store/orders',
      '/store/abandoned-checkouts',
      '/store/visitors/track',
      '/store/live/beacon',
    ]);
  });

  it('relays the abandoned checkout 200 as status only, and an off-contract success as 502 (D3466)', async () => {
    // Arrange
    const upserted = { status: 'abandoned' };
    const answers = [
      Response.json({ ...upserted, id: '7400000000000000001' }),
      Response.json({ status: 'converted' }),
      Response.json(upserted, { status: 201 }),
    ];
    const { deps } = depsWith(() => Promise.resolve(answers.shift() ?? new Response(null, { status: 500 })));
    // Act
    const statuses: unknown[] = [];
    for (let index = 0; index < 3; index += 1) {
      const call = postCall('abandoned-checkouts', '{}');
      const response = await handleStoreApiPost(call.request, call.segments, deps);
      statuses.push(response.status === 200 ? [200, await response.json()] : response.status);
    }
    // Assert
    expect(statuses).toEqual([[200, upserted], 502, 502]);
  });

  it('relays the live order intake with the client storeId removed and the host store signed', async () => {
    // Arrange
    const accepted = acceptedOrderFixture();
    const { deps, fetchUpstream } = depsWith(() => Promise.resolve(Response.json(accepted, { status: 201 })));
    const { request, segments } = postCall('orders', JSON.stringify({ storeId: '2002', quoteToken: 't' }));
    // Act
    const response = await handleStoreApiPost(request, segments, deps);
    // Assert
    expect([response.status, await response.json()]).toEqual([201, accepted]);
    expect(fetchUpstream).toHaveBeenCalledWith('/store/orders', {
      method: 'POST',
      body: JSON.stringify({ quoteToken: 't' }),
      storeId: STORE_A.storeId,
    });
  });

  it("writes the request User-Agent over the client's on the order route, clipped to 512 characters (D4502)", async () => {
    // Arrange
    const { deps, fetchUpstream } = depsWith();
    const agent = `Mozilla/5.0 (Linux; Android 14) ${'x'.repeat(600)}`;
    const forged = JSON.stringify({ quoteToken: 't', userAgent: 'forged', lines: LINES });
    const order = postCall('orders', forged, { ...SAME_ORIGIN, 'user-agent': agent });
    const quote = postCall('cart-quote', JSON.stringify({ lines: LINES }), { ...SAME_ORIGIN, 'user-agent': agent });
    const anonymous = postCall('orders', forged, SAME_ORIGIN);
    // Act
    for (const call of [order, quote, anonymous]) await handleStoreApiPost(call.request, call.segments, deps);
    // Assert
    const bodies = fetchUpstream.mock.calls.map(([, init]) => JSON.parse(init.body ?? '') as unknown);
    expect(bodies).toEqual([
      { quoteToken: 't', userAgent: agent.slice(0, 512), lines: LINES },
      { lines: LINES },
      { quoteToken: 't', lines: LINES },
    ]);
  });

  it('relays an upstream 400 as its code only', async () => {
    // Arrange
    const refusal = Response.json({ code: 'pricing.invalid-request', message: 'm', stack: 's' }, { status: 400 });
    const { deps } = depsWith(() => Promise.resolve(refusal));
    const { request, segments } = postCall('cart-quote', JSON.stringify({ lines: LINES }));
    // Act
    const response = await handleStoreApiPost(request, segments, deps);
    // Assert
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ code: 'pricing.invalid-request' });
  });

  it('relays an orders 409 with its fresh quote and answers 502 for a garbled one', async () => {
    // Arrange
    const quote = publicQuoteFixture();
    const valid = depsWith(() => Promise.resolve(Response.json({ code: 'QUOTE_MISMATCH', quote }, { status: 409 })));
    const garbled = depsWith(() => Promise.resolve(new Response('not json', { status: 409 })));
    const first = postCall('orders', '{}');
    const second = postCall('orders', '{}');
    // Act
    const relayed = await handleStoreApiPost(first.request, first.segments, valid.deps);
    const refused = await handleStoreApiPost(second.request, second.segments, garbled.deps);
    // Assert
    expect([relayed.status, await relayed.json()]).toEqual([409, { code: 'QUOTE_MISMATCH', quote }]);
    expect([refused.status, await refused.text()]).toEqual([502, '']);
  });

  it('answers 502 with an empty body and logs when the api cannot be reached', async () => {
    // Arrange
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { deps } = depsWith(() => Promise.reject(new TypeError('fetch failed')));
    const { request, segments } = postCall('cart-quote', '{}');
    // Act
    const response = await handleStoreApiPost(request, segments, deps);
    // Assert
    expect([response.status, await response.text()]).toEqual([502, '']);
    expect(errors).toHaveBeenCalledWith(expect.stringContaining('storefront.store_api.upstream_failed'));
    errors.mockRestore();
  });
});
