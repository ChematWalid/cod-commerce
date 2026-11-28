import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/** A local stand-in for Turnstile's siteverify (copy of auth's; tests never import another plugin's internals). */
export interface SiteverifyStub {
  /** `TURNSTILE_SITEVERIFY_URL` for the server under test. */
  readonly url: () => string;
  /** The JSON the next checks get. */
  answerWith(answer: Record<string, unknown>): void;
  /** The `response` field of each form the stub received. */
  readonly tokens: string[];
  readonly close: () => Promise<void>;
}

/** Starts a {@link SiteverifyStub} on a free local port. */
export async function startSiteverifyStub(): Promise<SiteverifyStub> {
  let answer: Record<string, unknown> = { success: false };
  const tokens: string[] = [];
  const server: Server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk: Buffer) => {
      body += chunk.toString();
    });
    request.on('end', () => {
      tokens.push(new URLSearchParams(body).get('response') ?? '');
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(answer));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: () => `http://127.0.0.1:${String(port)}/siteverify`,
    answerWith: (next) => {
      answer = next;
    },
    tokens,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
      }),
  };
}
