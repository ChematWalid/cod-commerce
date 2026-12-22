import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  type CarrierAccountView,
  CarrierAuthError,
  type CarrierCall,
  type CarrierHttpResponse,
  CarrierNoAnswerError,
  CarrierRateLimitedError,
  CarrierUnavailableError,
} from '@cod/shared';
import type { z } from 'zod';
import { CACHE_MAX_ENTRIES, PACE_MAX_WAIT_MS } from '../domain/constants';
import type { RequestPace } from '../domain/ports/request-pace.port';
import type { Operation, YalidineSignals } from '../domain/ports/signals.port';
import type { YalidineSystem } from '../domain/systems';

const SECOND_MS = 1_000;
const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_UNAUTHORIZED = 401;
const HTTP_TOO_MANY = 429;
const HTTP_SERVER_ERROR = 500;

/** What {@link YalidineApi} works with. */
export interface YalidineApiOptions extends Pick<YalidineSystem, 'baseUrl' | 'requestRate'> {
  readonly system: string;
  readonly signals: YalidineSignals;
  readonly pace: RequestPace;
  readonly now: () => number;
  /** Waits between two requests; it ends early when the call does. */
  readonly wait?: (ms: number, signal: AbortSignal) => Promise<void>;
}

/** One request; `path` is under the system's base URL, and `schema` says which answer is usable. */
export interface YalidineRequest<T> {
  readonly method: 'GET' | 'POST' | 'DELETE';
  readonly path: string;
  readonly body?: unknown;
  readonly schema: z.ZodType<T>;
  readonly operation: Operation;
}

interface Kept {
  readonly value: unknown;
  readonly until: number;
}

const waitFor = async (ms: number, signal: AbortSignal): Promise<void> => {
  await sleep(ms, undefined, { signal });
};

/** The `Retry-After` in seconds, or null for a date, a fraction or none. */
const retryAfterOf = (value = ''): number | null => (/^[1-9]\d*$/.test(value) ? Number(value) : null);

function jsonOf(body: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    // Not JSON: no schema accepts undefined, so the caller reports it as unreadable.
    return undefined;
  }
}

/** Requests to the Yalidine platform for any account of one system, paced, with every answer read the same way. */
export class YalidineApi {
  // shortcut: per process, move to Valkey if several workers together hit the carrier's limit
  private readonly kept = new Map<string, Kept>();

  constructor(private readonly options: YalidineApiOptions) {}

  /**
   * Sends one request, never repeated.
   *
   * @throws {CarrierAuthError} or {CarrierRateLimitedError} when the carrier did nothing; the latter also when it is
   * not this account's turn for a while, and then nothing was sent.
   * @throws {CarrierUnavailableError} or {CarrierNoAnswerError} when it may have done what was asked.
   */
  async ask<T>(account: CarrierAccountView, request: YalidineRequest<T>, call: CarrierCall): Promise<T> {
    await this.takeTurn(account.accountId, call.signal);
    const { method, path, body, schema, operation } = request;
    const response = await call.http.request(`${this.options.baseUrl}/${path}`, {
      method,
      headers: {
        accept: 'application/json',
        'X-API-ID': account.credentials['apiId'] ?? '',
        'X-API-TOKEN': account.credentials['apiToken'] ?? '',
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return this.read(response, schema, operation);
  }

  /** A GET whose answer is kept for `ttlMs`, for this account and this login only: no account sees another's. */
  async remember<T>(
    account: CarrierAccountView,
    request: Omit<YalidineRequest<T>, 'method' | 'body'> & { readonly ttlMs: number },
    call: CarrierCall,
  ): Promise<T> {
    const { ttlMs, ...asked } = request;
    const login = createHash('sha256').update(JSON.stringify(account.credentials)).digest('hex');
    const key = `${account.accountId}:${login}:${asked.path}`;
    const kept = this.kept.get(key);
    // The key holds the path, which is always read with the same schema.
    if (kept !== undefined && kept.until > this.options.now()) return kept.value as T;
    const value = await this.ask(account, { ...asked, method: 'GET' }, call);
    this.kept.delete(key);
    this.kept.set(key, { value, until: this.options.now() + ttlMs });
    const [oldest] = this.kept.keys();
    if (this.kept.size > CACHE_MAX_ENTRIES && oldest !== undefined) this.kept.delete(oldest);
    return value;
  }

  /** Reports an answer that cannot be used and gives the error to throw for it. */
  unreadable(operation: Operation, status?: number): CarrierNoAnswerError {
    this.options.signals.problem({
      system: this.options.system,
      operation,
      problem: 'answer_unreadable',
      ...(status === undefined ? {} : { status }),
    });
    return new CarrierNoAnswerError();
  }

  /** Waits for the account's turn, or puts the call off when that takes too long. */
  private async takeTurn(accountId: string, signal: AbortSignal): Promise<void> {
    const { pace, requestRate, system, wait = waitFor } = this.options;
    for (let waited = 0; ;) {
      const turn = await pace.consumeRule({ ...requestRate, outage: 'open' }, `carrier-request:${system}:${accountId}`);
      if (turn.allowed) return;
      const ms = turn.retryAfterSeconds * SECOND_MS;
      waited += ms;
      if (waited > PACE_MAX_WAIT_MS) throw new CarrierRateLimitedError(turn.retryAfterSeconds);
      await wait(ms, signal);
    }
  }

  private read<T>({ status, headers, body }: CarrierHttpResponse, schema: z.ZodType<T>, operation: Operation): T {
    if (status === HTTP_UNAUTHORIZED) throw new CarrierAuthError();
    if (status === HTTP_TOO_MANY) throw new CarrierRateLimitedError(retryAfterOf(headers['retry-after']));
    if (status >= HTTP_SERVER_ERROR) throw new CarrierUnavailableError();
    const answer = status === HTTP_OK || status === HTTP_CREATED ? schema.safeParse(jsonOf(body)) : undefined;
    if (answer?.success !== true) throw this.unreadable(operation, status);
    return answer.data;
  }
}
