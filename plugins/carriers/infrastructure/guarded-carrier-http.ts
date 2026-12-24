import type { ClientRequest, IncomingHttpHeaders, IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import {
  CarrierAnswerTooLargeError,
  type CarrierHttpRequest,
  type CarrierHttpResponse,
  CarrierNoAnswerError,
  CarrierUnavailableError,
} from '@cod/shared';
import { type PortPolicy, publicAddressesOf, SYSTEM_RESOLVER, vettedLookup, vetUrl } from '@cod/shared/outbound-guard';
import { context, createContextKey } from '@opentelemetry/api';
import type { CarrierHttpOf } from '../application/answer-within';
import {
  CARRIER_CONNECT_TIMEOUT_MS,
  CARRIER_PORT,
  CARRIER_REQUEST_MAX_BYTES,
  CARRIER_RESPONSE_MAX_BYTES,
} from '../domain/constants';

const CARRIER_PORTS: PortPolicy = { allows: (port) => port === CARRIER_PORT };

/** Node calls it for each connection, so a name that turns private is refused however often it was public (D2214). */
const PUBLIC_LOOKUP = vettedLookup(
  async (hostname) => (await publicAddressesOf(hostname, SYSTEM_RESOLVER)) ?? [],
  () => new CarrierUnavailableError(),
);

/**
 * `suppressTracing` of `@opentelemetry/core`, whose key is this registered symbol. The HTTP instrumentation records
 * `url.full`, where a carrier may want its token, and would send our trace id to the carrier.
 */
const SUPPRESS_TRACING_KEY = createContextKey('OpenTelemetry SDK Context Key SUPPRESS_TRACING');

const flatHeaders = (headers: IncomingHttpHeaders): Record<string, string> =>
  Object.fromEntries(
    Object.entries(headers).map(([name, value]) => [name, Array.isArray(value) ? value.join(', ') : (value ?? '')]),
  );

/** How an exchange ends. */
interface AnswerEnds {
  readonly done: (answer: CarrierHttpResponse) => void;
  readonly fail: () => void;
  readonly tooLarge: () => void;
}

/** Reads the whole answer; `fail` ends one that is cut short, `tooLarge` one that passes the size cap. */
function readAnswer(response: IncomingMessage, { done, fail, tooLarge }: AnswerEnds): void {
  const chunks: Buffer[] = [];
  let received = 0;
  response.on('data', (chunk: Buffer) => {
    received += chunk.length;
    if (received > CARRIER_RESPONSE_MAX_BYTES) tooLarge();
    else chunks.push(chunk);
  });
  response.on('error', fail);
  response.on('end', () => {
    done({ status: response.statusCode ?? 0, headers: flatHeaders(response.headers), body: Buffer.concat(chunks) });
  });
}

/** The request on a socket of its own: no agent, so no proxy and no connection another account opened. */
const connect = (url: URL, { method, headers }: CarrierHttpRequest): ClientRequest =>
  httpsRequest({
    hostname: url.hostname,
    servername: url.hostname,
    port: CARRIER_PORT,
    path: `${url.pathname}${url.search}`,
    method,
    headers: { 'accept-encoding': 'identity', ...headers },
    agent: false,
    lookup: PUBLIC_LOOKUP,
    // Said out loud, so `NODE_TLS_REJECT_UNAUTHORIZED` cannot switch it off.
    rejectUnauthorized: true,
  });

/** {@link connect} outside any trace. */
function open(url: URL, asked: CarrierHttpRequest): ClientRequest {
  try {
    return context.with(context.active().setValue(SUPPRESS_TRACING_KEY, true), () => connect(url, asked));
  } catch {
    // Node refuses a header it cannot write, and its error names the header.
    throw new CarrierUnavailableError();
  }
}

/** Sends an opened request. Node writes nothing of it before the TLS handshake, so until then it certainly was not sent (B1). */
function exchange(
  request: ClientRequest,
  body: CarrierHttpRequest['body'],
  signal: AbortSignal,
): Promise<CarrierHttpResponse> {
  return new Promise((resolve, reject) => {
    let maybeSent = false;
    const end = (settle: () => void): void => {
      clearTimeout(connecting);
      signal.removeEventListener('abort', fail);
      settle();
      request.destroy();
    };
    const fail = (): void => {
      end(() => {
        reject(maybeSent ? new CarrierNoAnswerError() : new CarrierUnavailableError());
      });
    };
    const connecting = setTimeout(fail, CARRIER_CONNECT_TIMEOUT_MS);
    signal.addEventListener('abort', fail);
    request.on('socket', (socket) =>
      socket.once('secureConnect', () => {
        maybeSent = true;
        clearTimeout(connecting);
      }),
    );
    request.on('error', fail);
    request.on('close', fail);
    request.on('response', (response) => {
      const done = (answer: CarrierHttpResponse): void => {
        end(() => {
          resolve(answer);
        });
      };
      const tooLarge = (): void => {
        end(() => {
          reject(new CarrierAnswerTooLargeError());
        });
      };
      readAnswer(response, { done, fail, tooLarge });
    });
    request.end(body);
  });
}

/** The URL when the guard lets it through: https on its own port, to a public name and never to an address. */
function vettedUrl(target: string): URL | null {
  const verdict = vetUrl(target, CARRIER_PORTS);
  return verdict.ok && verdict.url.protocol === 'https:' && !verdict.isIpLiteral ? verdict.url : null;
}

/**
 * The one way a carrier adapter reaches its carrier (D5122). A merchant may have typed the address, and the request
 * carries their credentials, so: https with a verified certificate, public addresses only, checked on every
 * connection, a redirect returned instead of followed, both bodies capped, and no trace of it in a span. Nothing here
 * can be configured, so nothing can switch it off.
 */
export const guardedCarrierHttp: CarrierHttpOf = (signal) => ({
  request: async (target, asked) => {
    const url = vettedUrl(target);
    const tooLarge = Buffer.byteLength(asked.body ?? '') > CARRIER_REQUEST_MAX_BYTES;
    if (url === null || tooLarge || signal.aborted) throw new CarrierUnavailableError();
    return exchange(open(url, asked), asked.body, signal);
  },
});
