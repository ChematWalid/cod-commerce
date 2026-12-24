import type { LookupAddress } from 'node:dns';
import type { RequestOptions } from 'node:https';
import type { LookupFunction } from 'node:net';
import {
  CarrierAnswerTooLargeError,
  type CarrierHttpRequest,
  CarrierInconclusiveError,
  CarrierNoAnswerError,
  CarrierUnavailableError,
} from '@cod/shared';
import { type CarrierFixture, type CarrierMockServer, carrierMockServer } from '@cod/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CARRIER_CONNECT_TIMEOUT_MS,
  CARRIER_REQUEST_MAX_BYTES,
  CARRIER_RESPONSE_MAX_BYTES,
} from '../../domain/constants';
import { guardedCarrierHttp } from '../../infrastructure/guarded-carrier-http';

const PUBLIC = '93.184.216.34';
const LOOPBACK = '127.0.0.1';
const URL_WITH_SECRET = 'https://api.example.dz/v1/parcels?token=synthetic-token';
const POST: CarrierHttpRequest = { method: 'POST', headers: { authorization: 'synthetic-token' }, body: '{"a":1}' };

/** The stubbed DNS, and where a connection the guard let through really goes: never the public internet. */
const world = vi.hoisted(() => ({
  resolve: (): Promise<string[]> => Promise.resolve([]),
  port: 0,
  requests: [] as RequestOptions[],
}));

vi.mock('node:dns/promises', () => ({
  lookup: async () => (await world.resolve()).map((address) => ({ address, family: 4 })),
}));

/** `node:https` over plain HTTP to the mock carrier, for want of a certificate: the client's own lookup still decides. */
vi.mock('node:https', async () => {
  const { request } = await import('node:http');
  const toMock =
    (vetted: LookupFunction): LookupFunction =>
    (hostname, options, callback) => {
      vetted(hostname, options, (error) => {
        const reached: LookupAddress[] = [{ address: LOOPBACK, family: 4 }];
        if (error === null) (callback as (error: null, all: LookupAddress[]) => void)(null, reached);
        else callback(error, '', 0);
      });
    };
  return {
    request: (options: RequestOptions) => {
      world.requests.push(options);
      const sent = request({ ...options, port: world.port, lookup: toMock(options.lookup as LookupFunction) });
      sent.on('socket', (socket) => socket.once('connect', () => socket.emit('secureConnect')));
      return sent;
    },
  };
});

let server: CarrierMockServer;
const ask = (url = URL_WITH_SECRET, request = POST, signal = AbortSignal.timeout(5_000)) =>
  guardedCarrierHttp(signal).request(url, request);
/** What the call failed with; undefined when it did not. */
const failureOf = (call: Promise<unknown>): Promise<unknown> =>
  call.then(
    () => undefined,
    (error: unknown) => error,
  );
const answering = (fixture: Omit<CarrierFixture, 'synthetic'>): void => {
  server.answer('POST /v1/parcels', { synthetic: true, ...fixture });
};

beforeEach(async () => {
  server = await carrierMockServer({ routes: {} });
  world.port = Number(new URL(server.url).port);
  world.resolve = () => Promise.resolve([PUBLIC]);
  world.requests = [];
});

afterEach(async () => {
  vi.useRealTimers();
  await server.close();
});

describe('guardedCarrierHttp (D5122)', () => {
  it('sends the request and answers the status, the lower-case headers and the bytes', async () => {
    // Arrange
    answering({ status: 422, headers: { 'X-Reason': 'phone' }, body: { ok: false } });

    // Act
    const answer = await ask();

    // Assert
    expect(answer).toMatchObject({ status: 422, headers: { 'x-reason': 'phone' } });
    expect(new TextDecoder().decode(answer.body)).toBe('{"ok":false}');
    expect(server.requests).toMatchObject([
      { method: 'POST', path: '/v1/parcels?token=synthetic-token', body: '{"a":1}' },
    ]);
    expect(server.requests[0]?.headers).toMatchObject({
      authorization: 'synthetic-token',
      host: `api.example.dz:${String(world.port)}`,
    });
  });

  it('verifies the certificate of the named host, on a socket of its own', async () => {
    // Arrange
    answering({});

    // Act
    await ask();
    await ask();

    // Assert
    expect(world.requests).toHaveLength(2);
    for (const options of world.requests) {
      expect(options).toMatchObject({
        port: 443,
        agent: false,
        rejectUnauthorized: true,
        servername: 'api.example.dz',
      });
    }
    expect(server.requests.map(({ headers }) => headers.connection)).toEqual(['close', 'close']);
  });

  it.each([
    ['http://api.example.dz/v1'],
    ['http://api.example.dz:443/v1'],
    ['https://api.example.dz:8443/v1'],
    ['https://user:synthetic@api.example.dz/v1'],
    ['https://localhost/v1'],
    ['https://postgres/v1'],
    ['https://169.254.169.254/latest'],
    ['https://[::1]/v1'],
    ['https://93.184.216.34/v1'],
    ['not a url'],
  ])('refuses %s without a connection', async (url) => {
    // Act
    const failure = await failureOf(ask(url));

    // Assert
    expect(failure).toBeInstanceOf(CarrierUnavailableError);
    expect(world.requests).toEqual([]);
  });

  it.each([
    [[LOOPBACK]],
    [['10.0.0.7']],
    [['169.254.169.254']],
    [['::1']],
    [['::ffff:127.0.0.1']],
    [[PUBLIC, '10.0.0.7']],
    [[]],
  ])('refuses a public name that resolves to %j', async (addresses) => {
    // Arrange
    world.resolve = () => Promise.resolve(addresses);

    // Act
    const failure = await failureOf(ask());

    // Assert
    expect(failure).toBeInstanceOf(CarrierUnavailableError);
    expect(server.requests).toEqual([]);
  });

  it('resolves and vets the name again on the next connection', async () => {
    // Arrange: public at first, then rebound to a private address
    const answers = [[PUBLIC], ['10.0.0.7']];
    world.resolve = () => Promise.resolve(answers.shift() ?? []);
    answering({});
    const http = guardedCarrierHttp(AbortSignal.timeout(5_000));

    // Act
    const first = await http.request(URL_WITH_SECRET, POST);
    const second = await failureOf(http.request(URL_WITH_SECRET, POST));

    // Assert
    expect(first.status).toBe(200);
    expect(second).toBeInstanceOf(CarrierUnavailableError);
    expect(server.requests).toHaveLength(1);
  });

  it.each([301, 302, 303, 307, 308])('returns a %i and never follows it', async (status) => {
    // Arrange
    answering({ status, headers: { location: 'https://elsewhere.example.com/steal' } });

    // Act
    const answer = await ask();

    // Assert
    expect(answer).toMatchObject({ status, headers: { location: 'https://elsewhere.example.com/steal' } });
    expect(server.requests).toHaveLength(1);
    expect(world.requests).toHaveLength(1);
  });

  it('refuses an oversized request before a connection, and takes one at the limit', async () => {
    // Arrange
    answering({});
    const largest = 'é'.repeat(CARRIER_REQUEST_MAX_BYTES / 2);

    // Act
    const failure = await failureOf(ask(URL_WITH_SECRET, { method: 'POST', body: `${largest}.` }));
    const answer = await ask(URL_WITH_SECRET, { method: 'POST', body: largest });

    // Assert
    expect(failure).toBeInstanceOf(CarrierUnavailableError);
    expect(answer.status).toBe(200);
    expect(world.requests).toHaveLength(1);
  });

  it('gives up on an oversized answer, and takes one at the limit', async () => {
    // Arrange
    answering({ rawBody: 'x'.repeat(CARRIER_RESPONSE_MAX_BYTES + 1) });
    const failure = await failureOf(ask());
    answering({ rawBody: 'x'.repeat(CARRIER_RESPONSE_MAX_BYTES) });

    // Act
    const answer = await ask();

    // Assert
    expect(failure).toBeInstanceOf(CarrierAnswerTooLargeError);
    // No breaker counts an inconclusive answer, and a create that got one stays unanswered: the parcel may be made.
    expect(failure).toBeInstanceOf(CarrierInconclusiveError);
    expect(answer.body.byteLength).toBe(CARRIER_RESPONSE_MAX_BYTES);
  });
});

describe('guardedCarrierHttp: was the request sent? (B1)', () => {
  it('says unavailable when the carrier refuses the connection', async () => {
    // Arrange
    await server.close();

    // Act
    const failure = await failureOf(ask());
    server = await carrierMockServer({ routes: {} });

    // Assert
    expect(failure).toBeInstanceOf(CarrierUnavailableError);
  });

  it('says unavailable when the call ends, or the connection takes too long, while DNS hangs', async () => {
    // Arrange
    world.resolve = () => new Promise(() => undefined);

    // Act
    const aborted = await failureOf(ask(URL_WITH_SECRET, POST, AbortSignal.timeout(20)));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const slow = failureOf(ask(URL_WITH_SECRET, POST, new AbortController().signal));
    await vi.advanceTimersByTimeAsync(CARRIER_CONNECT_TIMEOUT_MS);

    // Assert
    expect(aborted).toBeInstanceOf(CarrierUnavailableError);
    expect(await slow).toBeInstanceOf(CarrierUnavailableError);
  });

  it('sends nothing once the call is over, nor with a header that cannot be written', async () => {
    // Act
    const over = await failureOf(ask(URL_WITH_SECRET, POST, AbortSignal.abort()));
    const unwritable = await failureOf(ask(URL_WITH_SECRET, { method: 'GET', headers: { 'x-token': 'a\nb' } }));

    // Assert
    expect([over, unwritable]).toEqual([new CarrierUnavailableError(), new CarrierUnavailableError()]);
    expect(server.requests).toEqual([]);
  });

  it.each<[string, Omit<CarrierFixture, 'synthetic'>]>([
    ['never answers', { hang: true }],
    ['stops half-way', { headers: { 'content-length': '500' }, rawBody: 'half' }],
  ])('says no answer when the carrier got the request and %s', async (_name, fixture) => {
    // Arrange
    answering(fixture);

    // Act
    const failure = await failureOf(ask(URL_WITH_SECRET, POST, AbortSignal.timeout(300)));

    // Assert
    expect(failure).toBeInstanceOf(CarrierNoAnswerError);
    expect(server.requests).toHaveLength(1);
  });

  it('never names the address, the URL, a header or the cause in an error', async () => {
    // Arrange
    world.resolve = () => Promise.reject(new Error('ENOTFOUND api.example.dz at 10.0.0.53'));

    // Act
    const failure = await failureOf(ask());

    // Assert
    expect(failure).toEqual(new CarrierUnavailableError());
    expect(failure).not.toHaveProperty('cause');
    expect(JSON.stringify(failure, Object.getOwnPropertyNames(failure))).not.toMatch(
      /example\.dz|10\.0\.0\.53|synthetic-token/,
    );
  });
});
