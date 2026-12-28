import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendApiRequest } from '../dashboard/model/api-request';

class Refusal extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
  ) {
    super('refused');
  }
}

const transport = {
  baseUrl: 'http://api.test',
  token: 'store-a' as string | null,
  toError: (status: number, code: string | undefined) => new Refusal(status, code),
};

const answer = (status: number, body: string) => {
  const fetchMock = vi.fn(() => Promise.resolve(new Response(body, { status })));
  vi.stubGlobal('fetch', fetchMock);
  return () => fetchMock.mock.calls[0] as unknown as [string, RequestInit];
};

const headersSent = (init: RequestInit) => Object.fromEntries(new Headers(init.headers));

afterEach(() => vi.unstubAllGlobals());

describe('a dashboard REST request', () => {
  it('reads with the store token, the query and no time limit', async () => {
    const call = answer(200, '{"n":1}');

    const result = await sendApiRequest(transport, '/things', { params: { q: 'a b' } });

    const [url, init] = call();
    expect(result).toEqual({ n: 1 });
    expect(url).toBe('http://api.test/things?q=a+b');
    expect(init).toMatchObject({ method: 'GET', credentials: 'include', signal: null });
    expect(headersSent(init)).toEqual({ accept: 'application/json', 'vendure-token': 'store-a' });
  });

  it('says JSON on every write, even without a body, and limits its wait', async () => {
    const call = answer(200, '{}');

    await sendApiRequest({ ...transport, token: null }, '/things', { method: 'POST' });

    const [, init] = call();
    expect(headersSent(init)).toEqual({ accept: 'application/json', 'content-type': 'application/json' });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('sends the idempotency key of a write that has one', async () => {
    const call = answer(201, '{}');

    await sendApiRequest(transport, '/things', { method: 'POST', idempotencyKey: 'key-1' });

    expect(headersSent(call()[1])).toMatchObject({ 'idempotency-key': 'key-1' });
  });

  it('sends a delete and reads an empty answer as nothing', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
    vi.stubGlobal('fetch', fetchMock);

    await expect(sendApiRequest(transport, '/things/1', { method: 'DELETE' })).resolves.toBeUndefined();
  });

  it('turns a refusal into the caller’s error, with its code', async () => {
    answer(409, '{"code":"taken"}');

    await expect(sendApiRequest(transport, '/things')).rejects.toMatchObject({ status: 409, code: 'taken' });
  });

  it('keeps the status of an answer that is not JSON', async () => {
    answer(502, '<html>');

    await expect(sendApiRequest(transport, '/things')).rejects.toMatchObject({ status: 502, code: undefined });
  });
});
