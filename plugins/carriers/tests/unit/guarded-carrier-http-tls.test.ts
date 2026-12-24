import { once } from 'node:events';
import type * as Https from 'node:https';
import type { AddressInfo, LookupFunction } from 'node:net';
import { createServer, type Server } from 'node:tls';
import { CarrierNoAnswerError, CarrierUnavailableError } from '@cod/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { guardedCarrierHttp } from '../../infrastructure/guarded-carrier-http';

/** Anonymous TLS: a server that proves nothing about who it is, with no key or certificate to keep in the repository. */
const ANONYMOUS_TLS = { ciphers: 'aNULL:@SECLEVEL=0', maxVersion: 'TLSv1.2' } as const;

const world = vi.hoisted(() => ({ port: 0, override: {} }));

vi.mock('node:dns/promises', () => ({ lookup: () => Promise.resolve([{ address: '93.184.216.34', family: 4 }]) }));

/** The real `node:https`, sent to the local server instead of the public address. */
vi.mock('node:https', async (importOriginal) => {
  const { request } = await importOriginal<typeof Https>();
  const lookup: LookupFunction = (_hostname, _options, callback) => {
    (callback as (error: null, all: object[]) => void)(null, [{ address: '127.0.0.1', family: 4 }]);
  };
  return {
    request: (options: Https.RequestOptions) =>
      request({ ...options, ...ANONYMOUS_TLS, ...world.override, lookup, port: world.port }),
  };
});

let server: Server;
let received: string;

beforeEach(async () => {
  received = '';
  server = createServer(ANONYMOUS_TLS, (socket) => {
    socket.on('error', () => undefined);
    socket.on('data', (chunk: Buffer) => (received += chunk.toString()));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  world.port = (server.address() as AddressInfo).port;
  world.override = {};
});

afterEach(() => {
  vi.unstubAllEnvs();
  server.close();
});

const ask = (): Promise<unknown> =>
  guardedCarrierHttp(AbortSignal.timeout(500)).request('https://api.example.dz/v1', {
    method: 'POST',
    headers: { authorization: 'synthetic-token' },
    body: '{}',
  });

describe('guardedCarrierHttp over real TLS', () => {
  it('sends nothing to a server without a valid certificate, whatever the environment says', async () => {
    // Arrange
    vi.stubEnv('NODE_TLS_REJECT_UNAUTHORIZED', '0');

    // Act
    const call = ask();

    // Assert
    await expect(call).rejects.toBeInstanceOf(CarrierUnavailableError);
    expect(received).toBe('');
  });

  it('counts a request as sent once the handshake is over (B1)', async () => {
    // Arrange: the test alone accepts the server
    world.override = { rejectUnauthorized: false };

    // Act
    const call = ask();

    // Assert
    await expect(call).rejects.toBeInstanceOf(CarrierNoAnswerError);
    expect(received).toContain('synthetic-token');
  });
});
