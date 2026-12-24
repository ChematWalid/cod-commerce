import type { CarrierCall, CarrierHttpRequest, CarrierHttpResponse } from '@cod/shared';
import type { AdapterSignals } from '../../../domain/ports/adapter-signals.port';
import type { RequestPace } from '../../../domain/ports/request-pace.port';
import { CarrierApi, type CarrierApiOptions } from '../../../infrastructure/adapter-kit/carrier-api';

/** What the fake carrier answers; synthetic, written by hand from an `API-SOURCE.md` and never recorded. */
export interface Reply {
  readonly status?: number;
  readonly headers?: Readonly<Record<string, string>>;
  readonly json?: unknown;
  /** Sent as it is instead of `json`. */
  readonly text?: string;
  /** Thrown instead of an answer. */
  readonly error?: Error;
}

/** One request the fake got. */
export interface Asked {
  readonly method: string;
  readonly url: URL;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: unknown;
}

type Answer = Reply | ((asked: Asked) => Reply);

/** A carrier behind a fake `CarrierHttp`: it answers by method and path, reads the query and records every request. */
export class FakeCarrierSite {
  readonly asked: Asked[] = [];
  readonly routes = new Map<string, Answer>();
  readonly call: CarrierCall = {
    signal: new AbortController().signal,
    http: { request: (url, request) => Promise.resolve().then(() => this.answer(url, request)) },
  };

  /** Sets the answer of a route such as `GET /v1/wilayas/`. */
  on(route: string, answer: Answer): this {
    this.routes.set(route, answer);
    return this;
  }

  /** The requests of a method, as path and query. */
  sent(method: string): string[] {
    return this.asked.filter((asked) => asked.method === method).map(({ url }) => `${url.pathname}${url.search}`);
  }

  private answer(target: string, { method, headers = {}, body }: CarrierHttpRequest): CarrierHttpResponse {
    const url = new URL(target);
    const asked = {
      method,
      url,
      headers,
      body: body === undefined ? undefined : (JSON.parse(String(body)) as unknown),
    };
    this.asked.push(asked);
    const found = this.routes.get(`${method} ${url.pathname}`) ?? { status: 404 };
    const reply = typeof found === 'function' ? found(asked) : found;
    if (reply.error !== undefined) throw reply.error;
    const text = reply.text ?? (reply.json === undefined ? '' : JSON.stringify(reply.json));
    return { status: reply.status ?? 200, headers: reply.headers ?? {}, body: new TextEncoder().encode(text) };
  }
}

/** Keeps the reported problems as `operation problem`. */
export function recordingSignals(): AdapterSignals & { readonly seen: string[] } {
  const seen: string[] = [];
  return {
    seen,
    problem: ({ operation, problem }) => {
      seen.push(`${operation} ${problem}`);
    },
  };
}

/** A pace that always gives the turn and keeps the holds, which never end by themselves. */
export function paceOf(over: Partial<RequestPace> = {}): RequestPace & { readonly holds: Map<string, number> } {
  const holds = new Map<string, number>();
  return {
    holds,
    consumeRule: () => Promise.resolve({ allowed: true, retryAfterSeconds: 0 }),
    hold: (key, seconds) => {
      holds.set(key, seconds);
      return Promise.resolve();
    },
    isLocked: (key) => Promise.resolve({ locked: holds.has(key), retryAfterSeconds: holds.get(key) ?? 0 }),
    ...over,
  };
}

/** The real client on a clock the test moves, always given its turn unless `options` say otherwise. */
export function clientWith(
  options: Pick<CarrierApiOptions, 'system' | 'baseUrl' | 'headersOf'> & Partial<CarrierApiOptions>,
) {
  const signals = recordingSignals();
  const clock = { ms: 0 };
  const api = new CarrierApi({
    requestRates: [{ capacity: 5, windowSeconds: 8 }],
    signals,
    pace: paceOf(),
    now: () => clock.ms,
    ...options,
  });
  return { api, signals, clock };
}
