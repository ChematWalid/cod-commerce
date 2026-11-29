import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { forwardedJsonOf, postRefusalOf, relayPostAnswer } from '../../src/store-api/relay-policy';
import { type PostRoute, postRouteOf } from '../../src/store-api/store-api-route';
import { acceptedOrderFixture, publicQuoteFixture } from '../support/storefront-fixtures';

const HOST = 'a.localhost:3001';
const JSON_HEADERS = { 'content-type': 'application/json' };

function post(url: string, headers: Record<string, string>): NextRequest {
  return new NextRequest(url, { method: 'POST', headers: { host: HOST, ...headers }, body: '{}' });
}

function routeOf(path: string): PostRoute {
  const route = postRouteOf(path.split('/'));
  if (route === null) throw new Error(`no POST route ${path}`);
  return route;
}

const QUOTE_ROUTE = routeOf('cart-quote');
const ORDERS_ROUTE = routeOf('orders');

describe('relay POST refusals', () => {
  it.each([
    ['the http origin of the host', { origin: `http://${HOST}` }],
    ['the https origin of the host', { origin: `https://${HOST}` }],
    ['no origin on a same-origin fetch', { 'sec-fetch-site': 'same-origin' }],
  ])('lets %s through', (_name, headers) => {
    expect(postRefusalOf(post(`http://${HOST}/api/store/cart-quote`, { ...JSON_HEADERS, ...headers }))).toBeNull();
  });

  it.each([
    ['a foreign origin', { origin: 'https://evil.example' }],
    ['a look-alike origin', { origin: `https://${HOST}.evil.example` }],
    ['an opaque origin', { origin: 'null' }],
    ['no origin on a cross-site fetch', { 'sec-fetch-site': 'cross-site' }],
    ['no origin and no fetch metadata', {}],
  ])('refuses %s with 403', (_name, headers) => {
    expect(postRefusalOf(post(`http://${HOST}/api/store/cart-quote`, { ...JSON_HEADERS, ...headers }))).toBe(403);
  });

  it('refuses a query string with 400', () => {
    const request = post(`http://${HOST}/api/store/cart-quote?x=1`, { ...JSON_HEADERS, origin: `http://${HOST}` });
    expect(postRefusalOf(request)).toBe(400);
  });

  it.each(['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x'])(
    'refuses the content type %s with 415',
    (contentType) => {
      const request = post(`http://${HOST}/api/store/cart-quote`, {
        'content-type': contentType,
        origin: `http://${HOST}`,
      });
      expect(postRefusalOf(request)).toBe(415);
    },
  );

  it('accepts JSON with a charset', () => {
    const request = post(`http://${HOST}/api/store/cart-quote`, {
      'content-type': 'application/json; charset=utf-8',
      origin: `http://${HOST}`,
    });
    expect(postRefusalOf(request)).toBeNull();
  });
});

describe('forwarded JSON body', () => {
  it('removes a client storeId and businessId and keeps the rest', () => {
    // Act
    const forwarded = forwardedJsonOf('{"storeId":"2002","businessId":"2","lines":[{"variantId":"1","quantity":1}]}');
    // Assert
    expect(forwarded).toEqual({ ok: true, body: '{"lines":[{"variantId":"1","quantity":1}]}' });
  });

  it.each(['{"a":', '', '[1,2]', '"text"', 'null', '42'])('refuses %j, which is not a JSON object', (text) => {
    expect(forwardedJsonOf(text)).toEqual({ ok: false });
  });
});

describe('relayed upstream answer', () => {
  it('relays a success with its body, the upstream Date and no caching', async () => {
    // Arrange
    const date = 'Sat, 28 Nov 2026 10:00:00 GMT';
    const upstream = Response.json({ total: 5600 }, { headers: { date } });
    // Act
    const response = await relayPostAnswer(upstream, QUOTE_ROUTE);
    // Assert
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ total: 5600 });
    expect(response.headers.get('date')).toBe(date);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
  });

  it.each([400, 422])('relays a %i as its code only, never the message or stack', async (status) => {
    // Arrange
    const upstream = Response.json({ code: 'pricing.invalid-request', message: 'x', stack: 'at y' }, { status });
    // Act
    const response = await relayPostAnswer(upstream, QUOTE_ROUTE);
    // Assert
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ code: 'pricing.invalid-request' });
  });

  it('answers 502 for a refusal without a usable code', async () => {
    const upstream = Response.json({ message: '<script>' }, { status: 400 });
    const response = await relayPostAnswer(upstream, QUOTE_ROUTE);
    expect([response.status, await response.text()]).toEqual([502, '']);
  });

  it('relays an orders 409 with a valid fresh quote', async () => {
    // Arrange
    const quote = publicQuoteFixture();
    const upstream = Response.json({ code: 'QUOTE_MISMATCH', quote, debug: 'x' }, { status: 409 });
    // Act
    const response = await relayPostAnswer(upstream, ORDERS_ROUTE);
    // Assert
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ code: 'QUOTE_MISMATCH', quote });
  });

  it('answers 502 for an orders 409 whose quote is not a public quote', async () => {
    const upstream = Response.json({ code: 'QUOTE_MISMATCH', quote: { total: 'x' } }, { status: 409 });
    const response = await relayPostAnswer(upstream, ORDERS_ROUTE);
    expect([response.status, await response.text()]).toEqual([502, '']);
  });

  it('answers 502 for a 409 on a quote route', async () => {
    const upstream = Response.json({ code: 'QUOTE_MISMATCH', quote: publicQuoteFixture() }, { status: 409 });
    const response = await relayPostAnswer(upstream, QUOTE_ROUTE);
    expect([response.status, await response.text()]).toEqual([502, '']);
  });

  it.each([
    [404, 404],
    [500, 502],
  ])('answers an upstream %i as an empty %i', async (status, expected) => {
    const upstream = new Response('{"stack":"at x"}', { status });
    const response = await relayPostAnswer(upstream, QUOTE_ROUTE);
    expect([response.status, await response.text()]).toEqual([expected, '']);
  });

  it('relays an upstream 429 with its Retry-After', async () => {
    // Arrange
    const upstream = new Response('{"stack":"at x"}', { status: 429, headers: { 'retry-after': '30' } });
    // Act
    const response = await relayPostAnswer(upstream, QUOTE_ROUTE);
    // Assert
    expect([response.status, response.headers.get('retry-after'), await response.text()]).toEqual([429, '30', '']);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
  });

  it.each(['soon', '0', '3601', '1.5', 'Wed, 21 Oct 2026 07:28:00 GMT', ''])(
    'drops a non-numeric Retry-After %j',
    async (retryAfter) => {
      const upstream = new Response(null, { status: 429, headers: { 'retry-after': retryAfter } });
      const response = await relayPostAnswer(upstream, routeOf('visitors/track'));
      expect([response.status, response.headers.get('retry-after')]).toEqual([429, null]);
    },
  );

  it('relays a 202 spool answer', async () => {
    const upstream = Response.json({ status: 'received', debug: 'x' }, { status: 202 });
    const response = await relayPostAnswer(upstream, ORDERS_ROUTE);
    expect([response.status, await response.json()]).toEqual([202, { status: 'received' }]);
  });

  it('relays QUOTE_USED as a coded 409', async () => {
    const upstream = Response.json({ code: 'QUOTE_USED', message: 'x' }, { status: 409 });
    const response = await relayPostAnswer(upstream, ORDERS_ROUTE);
    expect([response.status, await response.json()]).toEqual([409, { code: 'QUOTE_USED' }]);
  });

  it('relays an order refusal as a coded 403', async () => {
    const upstream = Response.json({ code: 'order.refused', reasons: ['x'] }, { status: 403 });
    const response = await relayPostAnswer(upstream, ORDERS_ROUTE);
    expect([response.status, await response.json()]).toEqual([403, { code: 'order.refused' }]);
  });

  it('answers 502 for a 403 on a quote route', async () => {
    const upstream = Response.json({ code: 'order.refused' }, { status: 403 });
    const response = await relayPostAnswer(upstream, QUOTE_ROUTE);
    expect([response.status, await response.text()]).toEqual([502, '']);
  });

  it('relays a 201 that matches the accepted schema, without unknown keys', async () => {
    const accepted = acceptedOrderFixture();
    const upstream = Response.json({ ...accepted, internal: 'x' }, { status: 201 });
    const response = await relayPostAnswer(upstream, ORDERS_ROUTE);
    expect([response.status, await response.json()]).toEqual([201, accepted]);
  });

  it.each<[string, Response]>([
    ['a 201 off the accepted schema', Response.json({ id: 'x', status: 'pending' }, { status: 201 })],
    ['a 202 off the spool schema', Response.json({ status: 'queued' }, { status: 202 })],
    ['a 200 the order route never answers', Response.json(acceptedOrderFixture(), { status: 200 })],
  ])('rejects %s as 502', async (_name, upstream) => {
    const response = await relayPostAnswer(upstream, ORDERS_ROUTE);
    expect([response.status, await response.text()]).toEqual([502, '']);
  });

  it.each(['visitors/track', 'live/beacon'])('relays the empty 204 of %s and nothing else', async (path) => {
    // Act
    const recorded = await relayPostAnswer(new Response(null, { status: 204 }), routeOf(path));
    const other = await relayPostAnswer(Response.json({ id: 'x' }, { status: 200 }), routeOf(path));

    // Assert
    expect([recorded.status, await recorded.text()]).toEqual([204, '']);
    expect(recorded.headers.get('cache-control')).toBe('private, no-store');
    expect(other.status).toBe(502);
  });
});
