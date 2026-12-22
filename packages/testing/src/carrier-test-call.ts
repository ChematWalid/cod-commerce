import {
  type CarrierCall,
  type CarrierHttpRequest,
  type CarrierHttpResponse,
  CarrierNoAnswerError,
  CarrierUnavailableError,
} from '@cod/shared';
import type { CarrierMockServer } from './carrier-mock-server';

const MOCK_HOST = '127.0.0.1';

/** Whether `fetch` failed before anything was sent: nobody listens on the port. */
const isRefused = (error: unknown): boolean =>
  error instanceof Error && (error.cause as { code?: unknown } | undefined)?.code === 'ECONNREFUSED';

/** The path of `target` on the mock server; plain http is refused, as the real client does. */
function onMock(target: string, server: CarrierMockServer): URL {
  const { protocol, pathname, search } = new URL(target);
  if (protocol !== 'https:') throw new CarrierUnavailableError();
  // Set part by part: resolved as a reference, a path of `//host/x` would leave the mock server.
  return Object.assign(new URL(server.url), { pathname, search });
}

async function send(url: URL, request: CarrierHttpRequest, signal: AbortSignal): Promise<CarrierHttpResponse> {
  const { method, headers = {}, body = null } = request;
  try {
    // A copy, since `fetch` wants bytes on a plain ArrayBuffer.
    const sent = body instanceof Uint8Array ? new Uint8Array(body) : body;
    const answer = await fetch(url, { method, headers, body: sent, signal, redirect: 'manual' });
    return {
      status: answer.status,
      headers: Object.fromEntries(answer.headers),
      body: new Uint8Array(await answer.arrayBuffer()),
    };
  } catch (error: unknown) {
    throw isRefused(error) ? new CarrierUnavailableError() : new CarrierNoAnswerError();
  }
}

/**
 * The `call` of an adapter's contract tests (D5122). The guarded client refuses 127.0.0.1 and has no switch to allow
 * it, so tests get this one: whatever host the adapter names, the request goes to `server` and nowhere else.
 *
 * @throws when `server` is not on 127.0.0.1.
 */
export function carrierTestCall(
  server: CarrierMockServer,
  signal: AbortSignal = new AbortController().signal,
): CarrierCall {
  if (new URL(server.url).hostname !== MOCK_HOST) throw new Error(`The mock carrier must listen on ${MOCK_HOST}`);
  return { signal, http: { request: async (target, request) => send(onMock(target, server), request, signal) } };
}
