import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';
import { handleStoreApiPost, type StoreApiDeps } from '../../src/store-api/handle-store-api';
import type { NormalizedHost } from '../../src/tenancy/host';
import type { ResolvedStore } from '../../src/tenancy/store-resolver';
import { publicQuoteFixture } from '../support/storefront-fixtures';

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
  const mockOrderIntake = vi.fn<StoreApiDeps['mockOrderIntake']>(() =>
    Promise.resolve(Response.json({ id: 'mock-1' }, { status: 201 })),
  );
  const deps: StoreApiDeps = {
    fetchUpstream,
    resolveStore,
    loadProvinces,
    trustEdgeIp: () => false,
    orderSubmitMode: () => 'live',
    mockOrderIntake,
    ...overrides,
  };
  return { deps, fetchUpstream, resolveStore, mockOrderIntake };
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

  it('refuses a 40 KB chunked body without Content-Length with 413', async () => {
    // Arrange
    const { deps, fetchUpstream } = depsWith();
    const { request, segments } = postCall('cart-quote', chunkedBody(40_960, 4096));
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

  it('routes the shipping quote and the order relay to their api paths', async () => {
    // Arrange
    const { deps, fetchUpstream } = depsWith();
    const shipping = postCall('shipping-quote', '{}');
    const orders = postCall('orders', '{}');
    // Act
    await handleStoreApiPost(shipping.request, shipping.segments, deps);
    await handleStoreApiPost(orders.request, orders.segments, deps);
    // Assert
    expect(fetchUpstream.mock.calls.map(([path]) => path)).toEqual(['/store/shipping-quote', '/store/orders']);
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

  it('answers an order from the local mock in mock mode, with the host store and no api order call', async () => {
    // Arrange
    const { deps, fetchUpstream, mockOrderIntake } = depsWith(undefined, { orderSubmitMode: () => 'mock' });
    const { request, segments } = postCall('orders', JSON.stringify({ storeId: '2002', quoteToken: 't' }));
    // Act
    const response = await handleStoreApiPost(request, segments, deps);
    // Assert
    expect([response.status, await response.json()]).toEqual([201, { id: 'mock-1' }]);
    expect(mockOrderIntake).toHaveBeenCalledWith({
      method: 'POST',
      body: JSON.stringify({ quoteToken: 't' }),
      storeId: STORE_A.storeId,
    });
    expect(fetchUpstream).not.toHaveBeenCalled();
  });

  it('keeps the quote routes on the api in mock mode', async () => {
    const { deps, fetchUpstream, mockOrderIntake } = depsWith(undefined, { orderSubmitMode: () => 'mock' });
    const { request, segments } = postCall('cart-quote', JSON.stringify({ lines: LINES }));
    await handleStoreApiPost(request, segments, deps);
    expect(fetchUpstream).toHaveBeenCalledTimes(1);
    expect(mockOrderIntake).not.toHaveBeenCalled();
  });

  it('answers an empty 502 and logs when the order mode cannot be read', async () => {
    // Arrange: a mock outside development or test throws at the handler's re-check (D3309).
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const orderSubmitMode = (): never => {
      throw new Error('ORDER_SUBMIT_MODE=mock is allowed only when APP_ENV is development or test');
    };
    const { deps, fetchUpstream, mockOrderIntake } = depsWith(undefined, { orderSubmitMode });
    const { request, segments } = postCall('orders', '{}');
    // Act
    const response = await handleStoreApiPost(request, segments, deps);
    // Assert
    expect([response.status, await response.text()]).toEqual([502, '']);
    expect(fetchUpstream).not.toHaveBeenCalled();
    expect(mockOrderIntake).not.toHaveBeenCalled();
    errors.mockRestore();
  });
});
