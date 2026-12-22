import { CarrierNoAnswerError, CarrierUnavailableError } from '@cod/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type CarrierMockServer, carrierMockServer } from '../src/carrier-mock-server';
import { carrierTestCall } from '../src/carrier-test-call';

const PARCELS = 'https://api.example.dz/v1/parcels?page=2';
let server: CarrierMockServer;

beforeEach(async () => {
  server = await carrierMockServer({
    routes: {
      'POST /v1/parcels': { synthetic: true, status: 201, headers: { 'X-Id': '7' }, body: { ok: true } },
      'GET /v1/parcels': { synthetic: true, status: 302, headers: { location: 'https://elsewhere.example.com/' } },
    },
  });
});

afterEach(() => server.close());

describe('carrierTestCall', () => {
  it('sends every request to the mock server, whatever host the adapter names', async () => {
    const { http } = carrierTestCall(server);

    const answer = await http.request(PARCELS, { method: 'POST', headers: { authorization: 'synthetic' }, body: '{}' });

    expect(answer).toMatchObject({ status: 201, headers: { 'x-id': '7' } });
    expect(new TextDecoder().decode(answer.body)).toBe('{"ok":true}');
    expect(server.requests).toMatchObject([{ method: 'POST', path: '/v1/parcels?page=2', body: '{}' }]);
    expect(server.requests[0]?.headers.authorization).toBe('synthetic');
  });

  it('answers a redirect like the real client, and refuses plain http like it', async () => {
    const { http } = carrierTestCall(server);

    expect((await http.request(PARCELS, { method: 'GET' })).status).toBe(302);
    const plain = http.request(PARCELS.replace('https:', 'http:'), { method: 'GET' });
    await expect(plain).rejects.toBeInstanceOf(CarrierUnavailableError);
  });

  it('gives no answer when the call ends first, and is unavailable when the server is down', async () => {
    server.answer('GET /slow', { synthetic: true, hang: true });
    const slow = carrierTestCall(server, AbortSignal.timeout(50)).http.request('https://a.example.dz/slow', {
      method: 'GET',
    });
    await expect(slow).rejects.toBeInstanceOf(CarrierNoAnswerError);

    await server.close();
    const down = carrierTestCall(server).http.request(PARCELS, { method: 'GET' });
    await expect(down).rejects.toBeInstanceOf(CarrierUnavailableError);
    server = await carrierMockServer({ routes: {} });
  });

  it('keeps a path that looks like a host on the mock server', async () => {
    const answer = await carrierTestCall(server).http.request('https://a.example.dz//carrier.invalid/x', {
      method: 'GET',
    });

    expect(answer.status).toBe(404);
    expect(server.requests.map(({ path }) => path)).toEqual(['//carrier.invalid/x']);
  });

  it('reaches nothing but a mock server on 127.0.0.1', () => {
    expect(() => carrierTestCall({ ...server, url: 'http://api.example.dz' })).toThrow('127.0.0.1');
  });
});
