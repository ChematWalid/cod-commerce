import type { CarrierAccountView, CarrierCall, CarrierHttpRequest, CarrierHttpResponse } from '@cod/shared';
import type { RequestPace } from '../../domain/ports/request-pace.port';
import type { AdapterProblem, YalidineSignals } from '../../domain/ports/signals.port';
import { YalidineApi, type YalidineApiOptions } from '../../infrastructure/yalidine-api';

/** What the fake carrier answers; synthetic, written by hand from `API-SOURCE.md` and never recorded. */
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

export const listed = (data: readonly unknown[]): Reply => ({
  json: { has_more: false, total_data: data.length, data, links: {} },
});

/** A carrier behind a fake `CarrierHttp`: it answers by method and path, reads the query and records every request. */
export class FakeYalidine {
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

export const SYSTEM = 'yalidine';
export const TOKEN = 'synthetic-token';

export const accountOf = (over: Partial<CarrierAccountView> = {}): CarrierAccountView => ({
  accountId: '7',
  system: SYSTEM,
  autoValidate: false,
  credentials: { apiId: 'synthetic-id', apiToken: TOKEN },
  config: { departureWilaya: '16' },
  ...over,
});

/** Keeps the reported problems as `operation problem`. */
export function recordingSignals(): YalidineSignals & { readonly seen: string[] } {
  const seen: string[] = [];
  return {
    seen,
    problem: ({ operation, problem }: { operation: string; problem: AdapterProblem }) => {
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

/** The real client on a clock the test moves, always given its turn unless `over` says otherwise. */
export function apiWith(over: Partial<YalidineApiOptions> = {}) {
  const signals = recordingSignals();
  const clock = { ms: 0 };
  const api = new YalidineApi({
    system: SYSTEM,
    baseUrl: 'https://api.example.dz/v1',
    requestRates: [{ capacity: 5, windowSeconds: 8 }],
    signals,
    pace: paceOf(),
    now: () => clock.ms,
    ...over,
  });
  return { api, signals, clock };
}
