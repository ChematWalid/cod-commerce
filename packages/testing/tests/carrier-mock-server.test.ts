import { afterEach, describe, expect, it } from 'vitest';
import { type CarrierMockServer, type CarrierFixture, carrierMockServer } from '../src/carrier-mock-server';

const HANG_PATIENCE_MS = 200;
let server: CarrierMockServer | undefined;

async function serve(routes: Record<string, CarrierFixture>): Promise<CarrierMockServer> {
  server = await carrierMockServer({ routes });
  return server;
}

afterEach(async () => {
  await server?.close();
  server = undefined;
});

describe('carrierMockServer', () => {
  it('serves a fixture on 127.0.0.1 and records the request', async () => {
    const mock = await serve({ 'POST /parcels': { synthetic: true, body: { tracking: 'T1' } } });

    const answer = await fetch(`${mock.url}/parcels?v=2`, { method: 'POST', body: '{"a":1}', headers: { 'x-k': 'v' } });

    expect(mock.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ tracking: 'T1' });
    expect(mock.requests).toMatchObject([{ method: 'POST', path: '/parcels?v=2', body: '{"a":1}' }]);
    expect(mock.requests[0]?.headers['x-k']).toBe('v');
  });

  it.each([401, 429, 500, 503])('answers %i with its headers', async (status) => {
    const mock = await serve({ 'GET /x': { synthetic: true, status, headers: { 'retry-after': '7' } } });

    const answer = await fetch(`${mock.url}/x`);

    expect(answer.status).toBe(status);
    expect(answer.headers.get('retry-after')).toBe('7');
  });

  it('answers a malformed body as given', async () => {
    const mock = await serve({ 'GET /x': { synthetic: true, rawBody: '{"broken' } });

    const answer = await fetch(`${mock.url}/x`);

    await expect(answer.json()).rejects.toThrow();
  });

  it('hangs until the caller gives up, and still closes', async () => {
    const mock = await serve({ 'GET /x': { synthetic: true, hang: true } });

    await expect(fetch(`${mock.url}/x`, { signal: AbortSignal.timeout(HANG_PATIENCE_MS) })).rejects.toThrow();
    expect(mock.requests).toHaveLength(1);
  });

  it('can change a route between calls and answers 404 for an unknown one', async () => {
    const mock = await serve({ 'GET /x': { synthetic: true, status: 500 } });
    mock.answer('GET /x', { synthetic: true });

    expect((await fetch(`${mock.url}/x`)).status).toBe(200);
    expect((await fetch(`${mock.url}/y`)).status).toBe(404);
  });

  it('refuses a fixture that does not say it is synthetic', async () => {
    const recorded = { body: {} } as unknown as CarrierFixture;

    await expect(carrierMockServer({ routes: { 'GET /x': recorded } })).rejects.toThrow(/synthetic/);
    const mock = await serve({});
    expect(() => {
      mock.answer('GET /x', recorded);
    }).toThrow(/synthetic/);
  });
});
