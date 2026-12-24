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
import { jsonOf } from '../domain/answers';
import {
  CACHE_MAX_ENTRIES,
  HOLD_DEFAULT_SECONDS,
  HOLD_MAX_SECONDS,
  LABEL_SITE_WAIT_MS,
  PACE_MAX_WAIT_MS,
} from '../domain/constants';
import type { RequestPace } from '../domain/ports/request-pace.port';
import type { Operation, YalidineSignals } from '../domain/ports/signals.port';
import type { YalidineSystem } from '../domain/systems';

const SECOND_MS = 1_000;
const PDF_MARK = '%PDF-';
const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_UNAUTHORIZED = 401;
const HTTP_TOO_MANY = 429;
const HTTP_SERVER_ERROR = 500;

/** What {@link YalidineApi} works with. */
export interface YalidineApiOptions extends Pick<YalidineSystem, 'baseUrl' | 'requestRates'> {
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

type RequestRate = YalidineSystem['requestRates'][number];

interface Kept {
  readonly value: unknown;
  readonly until: number;
}

const hashOf = (text: string): string => createHash('sha256').update(text).digest('hex');

/** It was not the request's turn, so it never left. */
const putOff = (seconds: number): CarrierRateLimitedError => new CarrierRateLimitedError(seconds, { notSent: true });

/** What a site answers, or null when it cannot be reached or stays silent for {@link LABEL_SITE_WAIT_MS}. */
async function pageOf(url: string, { http }: CarrierCall): Promise<CarrierHttpResponse | null> {
  const silent = new Promise<null>((resolve) => {
    setTimeout(resolve, LABEL_SITE_WAIT_MS, null).unref();
  });
  try {
    return await Promise.race([http.request(url, { method: 'GET', headers: { accept: 'application/pdf' } }), silent]);
  } catch (error: unknown) {
    if (error instanceof CarrierUnavailableError || error instanceof CarrierNoAnswerError) return null;
    throw error;
  }
}

const waitFor = async (ms: number, signal: AbortSignal): Promise<void> => {
  await sleep(ms, undefined, { signal });
};

/** The seconds a `Retry-After` asks for, given in seconds or as a date. */
function retryAfterOf(value: string, now: number): number {
  const seconds = /^\d+$/.test(value) ? Number(value) : Math.ceil((Date.parse(value) - now) / SECOND_MS);
  return seconds > 0 ? Math.min(seconds, HOLD_MAX_SECONDS) : HOLD_DEFAULT_SECONDS;
}

/** Requests to the Yalidine platform for any account of one system, paced, with every answer read the same way. */
export class YalidineApi {
  // shortcut: per process, move to Valkey if several workers together hit the carrier's limit
  private readonly kept = new Map<string, Kept>();

  constructor(private readonly options: YalidineApiOptions) {}

  /**
   * Sends one request, never repeated.
   *
   * @throws {CarrierAuthError} or {CarrierRateLimitedError} when the carrier did nothing; the latter also, as `notSent`,
   * when it is not this account's turn for a while, or the carrier asked for a pause before.
   * @throws {CarrierUnavailableError} or {CarrierNoAnswerError} when it may have done what was asked.
   */
  async ask<T>(account: CarrierAccountView, request: YalidineRequest<T>, call: CarrierCall): Promise<T> {
    // Of the login too: new credentials are not the ones the carrier asked to wait.
    const login = hashOf(account.credentials['apiId'] ?? '');
    const holdKey = `carrier-hold:${this.options.system}:${account.accountId}:${login}`;
    const { locked, retryAfterSeconds } = await this.options.pace.isLocked(holdKey);
    if (locked) throw putOff(retryAfterSeconds);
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
    if (response.status === HTTP_TOO_MANY) {
      const seconds = retryAfterOf(response.headers['retry-after'] ?? '', this.options.now());
      await this.options.pace.hold(holdKey, seconds);
      throw new CarrierRateLimitedError(seconds);
    }
    return this.read(response, schema, operation);
  }

  /** A GET whose answer is kept for `ttlMs`, for this account and this login only: no account sees another's. */
  async remember<T>(
    account: CarrierAccountView,
    request: Omit<YalidineRequest<T>, 'method' | 'body'> & { readonly ttlMs: number },
    call: CarrierCall,
  ): Promise<T> {
    const { ttlMs, ...asked } = request;
    const login = hashOf(JSON.stringify(account.credentials));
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

  /**
   * A PDF on one of the carrier's sites, asked for without any credential; null, reported, for anything else. The site
   * is not the API: when it is down or silent, the account's breaker must not stop the dispatches.
   *
   * @throws {CarrierRateLimitedError} when the site asks for a pause.
   */
  async fetchPdf(url: string, call: CarrierCall): Promise<Uint8Array | null> {
    const response = await pageOf(url, call);
    if (response === null) {
      this.unreadable('labels');
      return null;
    }
    const { status, headers, body } = response;
    if (status === HTTP_TOO_MANY) {
      throw new CarrierRateLimitedError(retryAfterOf(headers['retry-after'] ?? '', this.options.now()));
    }
    if (status === HTTP_OK && new TextDecoder().decode(body.subarray(0, PDF_MARK.length)) === PDF_MARK) return body;
    this.unreadable('labels', status);
    return null;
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

  /** Takes the account's turn under every limit, the shortest first: a wait for it must not use up the longer ones. */
  private async takeTurn(accountId: string, signal: AbortSignal): Promise<void> {
    const { requestRates, system } = this.options;
    for (const rate of requestRates) {
      await this.takeToken(rate, `carrier-request:${system}:${accountId}:${String(rate.windowSeconds)}`, signal);
    }
  }

  /** Waits for a token, or puts the call off when that takes too long. */
  private async takeToken(rate: RequestRate, key: string, signal: AbortSignal): Promise<void> {
    const { pace, wait = waitFor } = this.options;
    for (let waited = 0; ;) {
      const turn = await pace.consumeRule({ ...rate, outage: 'open' }, key);
      if (turn.allowed) return;
      const ms = turn.retryAfterSeconds * SECOND_MS;
      waited += ms;
      if (waited > PACE_MAX_WAIT_MS) throw putOff(turn.retryAfterSeconds);
      try {
        await wait(ms, signal);
      } catch (error: unknown) {
        if (signal.aborted) throw putOff(turn.retryAfterSeconds);
        throw error;
      }
    }
  }

  private read<T>({ status, body }: CarrierHttpResponse, schema: z.ZodType<T>, operation: Operation): T {
    if (status === HTTP_UNAUTHORIZED) throw new CarrierAuthError();
    if (status >= HTTP_SERVER_ERROR) throw new CarrierUnavailableError();
    const answer = status === HTTP_OK || status === HTTP_CREATED ? schema.safeParse(jsonOf(body)) : undefined;
    if (answer?.success !== true) throw this.unreadable(operation, status);
    return answer.data;
  }
}
