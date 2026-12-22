// First: it patches Express, which `@vendure/core` loads.
import { recordedSpans, requestSpanMiddleware } from './support/express-spans';
import { inspect } from 'node:util';
import { CARRIER_ROUTES } from '@cod/shared';
import { parseInternalKeys, type InternalSigningKey } from '@cod/shared/internal-auth';
import type { ErrorHandlerStrategy, VendureLogger } from '@vendure/core';
import { createTestEnvironment } from '@vendure/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildE2eConfig, E2E_INITIAL_DATA, e2eBullPrefix, removeBullKeys } from './support/e2e-config';
import { E2E_PORTS } from './support/ports';
import { type RawResponse, sendRaw, signedHeaders } from './support/signed-request';

const SUITE = 'malformed-body';
const PORT = E2E_PORTS.malformedBody;
/** Synthetic, as in `internal-only.e2e.test.ts`. */
const KEYS = 'k1:synthetic-internal-e2e-secret-000000000000';
const KEY = parseInternalKeys(KEYS)[0] as InternalSigningKey;

/** Stands for a carrier token; no four characters of it appear in a log line, a route or a stack by chance. */
const MARKER = 'Zq7Xw9Kv3Jt5';
const FRAGMENT_LENGTH = 4;
const FRAGMENTS = Array.from({ length: MARKER.length - FRAGMENT_LENGTH + 1 }, (_, at) =>
  MARKER.slice(at, at + FRAGMENT_LENGTH),
);

const REST_PATH = CARRIER_ROUTES.accounts;
const ADMIN_API_PATH = '/admin-api';
const JSON_TYPE = 'application/json';

/** Broken JSON; Node's parse error quotes the text around the place where it gives up. */
const BROKEN_BODIES = [
  ['quoted, just before the fault', `{"token":"${MARKER}","b":oops}`],
  ['unquoted, at the fault', `{"token":${MARKER}}`],
  ['the whole body', MARKER],
] as const;

const seen: { logged: unknown[][]; handled: string[] } = { logged: [], handled: [] };
const record = (...line: unknown[]): void => {
  seen.logged.push(line);
};
const logger: VendureLogger = { error: record, warn: record, info: record, verbose: record, debug: record };
const errorHandler: ErrorHandlerStrategy = {
  handleServerError: (error) => {
    // Hidden fields and the cause too: a reporter may send any of them.
    seen.handled.push(inspect(error, { depth: 5, showHidden: true, maxStringLength: null }));
  },
  handleWorkerError: () => undefined,
};

const spanExceptions = (): string[] =>
  recordedSpans
    .getFinishedSpans()
    .flatMap((span) => [
      ...span.events.map((event) => JSON.stringify(event.attributes)),
      ...(span.status.message === undefined ? [] : [span.status.message]),
    ]);

/** The places a part of the marker reached, each with the first text that holds it. */
function leaks(response: RawResponse): Record<string, string> {
  const sinks = {
    answer: [response.body, JSON.stringify(response.headers)],
    log: seen.logged.map((line) => inspect(line, { maxStringLength: null })),
    errorHandlers: seen.handled,
    spans: spanExceptions(),
  };
  return Object.fromEntries(
    Object.entries(sinks).flatMap(([sink, texts]) => {
      const leaking = texts.find((text) => FRAGMENTS.some((fragment) => text.includes(fragment)));
      return leaking === undefined ? [] : [[sink, leaking.slice(0, 300)]];
    }),
  );
}

function post(path: string, body: string, headers: Record<string, string> = {}): Promise<RawResponse> {
  return sendRaw({
    port: PORT,
    method: 'POST',
    path,
    host: 'api.localhost',
    body,
    headers: { 'content-type': JSON_TYPE, ...headers },
  });
}

describe('a request body the server cannot parse', () => {
  const { server } = createTestEnvironment(
    buildE2eConfig(
      {
        logger,
        systemOptions: { errorHandlers: [errorHandler] },
        apiOptions: { port: PORT, middleware: [requestSpanMiddleware] },
      },
      {
        suite: SUITE,
        port: PORT,
        env: { INTERNAL_HMAC_KEYS: KEYS, INTERNAL_HMAC_ACTIVE_KID: 'k1' },
      },
    ),
  );

  beforeAll(async () => {
    await server.init({ initialData: E2E_INITIAL_DATA, customerCount: 0 });
  });

  beforeEach(() => {
    seen.logged = [];
    seen.handled = [];
    recordedSpans.reset();
  });

  afterAll(async () => {
    await server.destroy();
    await removeBullKeys(e2eBullPrefix(SUITE));
  });

  describe.each([
    ['a dashboard REST route', REST_PATH],
    ['the Admin API', ADMIN_API_PATH],
  ])('on %s', (_name, path) => {
    it.each(BROKEN_BODIES)('answers a fixed 400 and quotes nothing (%s)', async (_case, body) => {
      // Act
      const response = await post(path, body);

      // Assert
      expect(leaks(response)).toEqual({});
      expect(response.status).toBe(400);
      expect(JSON.parse(response.body)).toMatchObject({
        statusCode: 400,
        message: 'The request body is not valid JSON',
      });
      // The sinks were really watched, and the answer is still readable cross-origin.
      expect(seen.logged).not.toEqual([]);
      expect(seen.handled).toHaveLength(1);
      expect(spanExceptions()).not.toEqual([]);
      expect(response.headers['access-control-allow-origin']).toBeDefined();
    });
  });

  it.each([
    ['the Shop API', '/shop-api', 404],
    ['a storefront route', '/store/resolve', 404],
    ['a webhook', '/webhooks/unknown/account', 404],
  ])('quotes nothing on %s, signed', async (_name, path, status) => {
    for (const [, body] of BROKEN_BODIES) {
      // Act
      const response = await post(path, body, signedHeaders(KEY, { method: 'POST', path, body }));

      // Assert
      expect(leaks(response)).toEqual({});
      expect(response.status).toBe(status);
    }
  });

  it('keeps the raw body of a refused form from the error handlers', async () => {
    // Arrange: over the parser's 1000 parameters
    const body = `token=${MARKER}${'&a=1'.repeat(1001)}`;

    // Act
    const response = await post(REST_PATH, body, { 'content-type': 'application/x-www-form-urlencoded' });

    // Assert
    expect(leaks(response)).toEqual({});
    expect(response.status).toBe(413);
    expect(JSON.parse(response.body)).toMatchObject({ message: 'too many parameters' });
  });

  it('still answers 413 to a body over the limit', async () => {
    // Act
    const response = await post(REST_PATH, JSON.stringify({ token: 'x'.repeat(102_400) }));

    // Assert
    expect(response.status).toBe(413);
    expect(JSON.parse(response.body)).toMatchObject({ statusCode: 413, message: 'request entity too large' });
  });

  it('still answers 415 to a charset it does not read', async () => {
    // Act
    const response = await post(REST_PATH, '{}', { 'content-type': `${JSON_TYPE}; charset=latin1` });

    // Assert
    expect(response.status).toBe(415);
    expect(JSON.parse(response.body)).toMatchObject({ statusCode: 415, message: 'unsupported charset "LATIN1"' });
  });
});
