import { createServer, type Server } from 'node:http';

/** What siteverify answers for a token it has already checked once: Turnstile tokens are single-use (D3441). */
const DUPLICATE_TOKEN_ANSWER = { success: false, 'error-codes': ['timeout-or-duplicate'] };

/** What the stub answers for each token it has not seen yet. */
export type SiteverifyAnswerOf = (token: string) => Record<string, unknown>;

/**
 * A local stand-in for Turnstile's siteverify (the pattern of the order intake's and auth's integration stubs, which
 * the server's tests do not import). It listens on a fixed port, so the server config, built before any hook runs, can
 * name it, and it answers each token through `answerOf`. Like the real one, it refuses a token it has already seen.
 */
export interface SiteverifyStub {
  /** `TURNSTILE_SITEVERIFY_URL` for the server under test. */
  readonly url: string;
  /** The `response` field of each form the stub received. */
  readonly tokens: readonly string[];
  readonly close: () => Promise<void>;
}

/** The siteverify URL of a stub on `port`, known before it listens. */
export const siteverifyUrlOf = (port: number): string => `http://127.0.0.1:${String(port)}/siteverify`;

/** Starts a {@link SiteverifyStub} on `port` that answers each unseen token with `answerOf(token)`. */
export async function startSiteverifyStub(port: number, answerOf: SiteverifyAnswerOf): Promise<SiteverifyStub> {
  const tokens: string[] = [];
  const server: Server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk: Buffer) => {
      body += chunk.toString();
    });
    request.on('end', () => {
      const token = new URLSearchParams(body).get('response') ?? '';
      const reply = tokens.includes(token) ? DUPLICATE_TOKEN_ANSWER : answerOf(token);
      tokens.push(token);
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(reply));
    });
  });
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  return {
    url: siteverifyUrlOf(port),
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
