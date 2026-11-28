import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { forwardedJsonOf, postRefusalOf, relayPostAnswer } from '../../src/store-api/relay-policy';
import { publicQuoteFixture } from '../support/storefront-fixtures';

const HOST = 'a.localhost:3001';
const JSON_HEADERS = { 'content-type': 'application/json' };

function post(url: string, headers: Record<string, string>): NextRequest {
  return new NextRequest(url, { method: 'POST', headers: { host: HOST, ...headers }, body: '{}' });
}

const QUOTE_ROUTE = { upstream: '/store/cart-quote', conflictCarriesQuote: false, orderIntake: false };
const ORDERS_ROUTE = { upstream: '/store/orders', conflictCarriesQuote: true, orderIntake: true };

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
    [429, 502],
    [500, 502],
  ])('answers an upstream %i as an empty %i', async (status, expected) => {
    const upstream = new Response('{"stack":"at x"}', { status });
    const response = await relayPostAnswer(upstream, QUOTE_ROUTE);
    expect([response.status, await response.text()]).toEqual([expected, '']);
  });
});
