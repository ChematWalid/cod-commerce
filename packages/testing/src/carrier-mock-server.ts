import { once } from 'node:events';
import { createServer, type IncomingHttpHeaders, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

const HOST = '127.0.0.1';

/** One canned answer. `synthetic: true` states that it was written by hand, not recorded from a real account. */
export interface CarrierFixture {
  readonly synthetic: true;
  /** Default 200. */
  readonly status?: number;
  readonly headers?: Readonly<Record<string, string>>;
  /** Sent as JSON. */
  readonly body?: unknown;
  /** Sent byte for byte instead of `body`, for a malformed answer. */
  readonly rawBody?: string;
  /** Never answer. */
  readonly hang?: boolean;
}

/** What the server was asked. */
export interface CarrierMockRequest {
  readonly method: string;
  /** Path and query. */
  readonly path: string;
  readonly headers: IncomingHttpHeaders;
  readonly body: string;
}

/** A running mock carrier. */
export interface CarrierMockServer {
  readonly url: string;
  readonly requests: readonly CarrierMockRequest[];
  /** Replaces the fixture of a route such as `POST /parcels` (the query is not part of it). */
  answer(route: string, fixture: CarrierFixture): void;
  close(): Promise<void>;
}

function assertSynthetic(route: string, fixture: CarrierFixture): void {
  // Fixtures are loaded from JSON files, so the type alone cannot hold this.
  if ((fixture.synthetic as unknown) !== true) {
    throw new Error(`Carrier fixture "${route}" is not marked synthetic: true`);
  }
}

async function readRequest(request: IncomingMessage): Promise<CarrierMockRequest> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  const { method = '', url = '', headers } = request;
  return { method, path: url, headers, body: Buffer.concat(chunks).toString('utf8') };
}

function reply(response: ServerResponse, fixture: CarrierFixture | undefined): void {
  if (fixture === undefined) {
    response.writeHead(404).end();
    return;
  }
  if (fixture.hang === true) return;
  response.writeHead(fixture.status ?? 200, { 'content-type': 'application/json', ...fixture.headers });
  response.end(fixture.rawBody ?? (fixture.body === undefined ? '' : JSON.stringify(fixture.body)));
}

/**
 * A carrier API for adapter contract tests (P5.S1, reused by P5.S4 to P5.S7): serves fixtures by `METHOD /path` on a
 * free port of 127.0.0.1 and records every request.
 *
 * @throws when a fixture is not marked `synthetic: true`.
 */
export async function carrierMockServer(options: {
  readonly routes: Readonly<Record<string, CarrierFixture>>;
}): Promise<CarrierMockServer> {
  const routes = new Map<string, CarrierFixture>();
  const answer = (route: string, fixture: CarrierFixture): void => {
    assertSynthetic(route, fixture);
    routes.set(route, fixture);
  };
  for (const [route, fixture] of Object.entries(options.routes)) answer(route, fixture);
  const requests: CarrierMockRequest[] = [];
  const server = createServer((request, response) => {
    void readRequest(request).then(
      (received) => {
        requests.push(received);
        reply(response, routes.get(`${received.method} ${received.path.split('?')[0] ?? ''}`));
      },
      // The caller dropped the request while sending it.
      () => response.destroy(),
    );
  });
  server.listen(0, HOST);
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://${HOST}:${String(port)}`,
    requests,
    answer,
    close: async () => {
      server.closeAllConnections();
      server.close();
      await once(server, 'close');
    },
  };
}
