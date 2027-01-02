import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  type CarrierAccountView,
  CarrierAnswerTooLargeError,
  CarrierAuthError,
  type CarrierCall,
  type CarrierHttpRequest,
  type CarrierHttpResponse,
  CarrierNoAnswerError,
  CarrierRateLimitedError,
  CarrierUnavailableError,
  carrierJsonOf,
  DomainError,
} from '@cod/shared';
import type { z } from 'zod';
import {
  CACHE_MAX_ENTRIES,
  HOLD_DEFAULT_SECONDS,
  HOLD_MAX_SECONDS,
  LABEL_SITE_WAIT_MS,
  PACE_MAX_WAIT_MS,
} from '../../domain/adapter-kit';
import type { AdapterOperation, AdapterSignals } from '../../domain/ports/adapter-signals.port';
import type { RequestPace } from '../../domain/ports/request-pace.port';

const SECOND_MS = 1_000;
const PDF_MARK = '%PDF-';
const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_UNAUTHORIZED = 401;
const HTTP_TOO_MANY = 429;
const HTTP_SERVER_ERROR = 500;

/** One limit of a carrier: a token bucket of `capacity`, full again after `windowSeconds`. */
export interface RequestRate {
  readonly capacity: number;
  readonly windowSeconds: number;
}

/** What {@link CarrierApi} works with. */
export interface CarrierApiOptions {
  readonly system: string;
  /** Without a slash at the end; a function for a carrier whose accounts have their own host. */
  readonly baseUrl: string | ((account: CarrierAccountView) => string);
  /** The carrier's limits per account, the shortest window first. */
  readonly requestRates: readonly RequestRate[];
  /** The headers that sign an account in. */
  readonly headersOf: (account: CarrierAccountView) => Readonly<Record<string, string>>;
  /** What the carrier counts requests by, when that is less than the whole login: a pause it asks for is for this. */
  readonly loginOf?: (account: CarrierAccountView) => string;
  /** The statuses that say the login is wrong; 401 when left out. */
  readonly authStatuses?: readonly number[];
  /** Whether the JSON says that the login is refused, for a carrier that does not (only) say it by the status. */
  readonly isLoginRefused?: (json: unknown) => boolean;
  readonly signals: AdapterSignals;
  readonly pace: RequestPace;
  readonly now: () => number;
  /** Waits between two requests; it ends early when the call does. */
  readonly wait?: (ms: number, signal: AbortSignal) => Promise<void>;
}

/** One request; `path` is under the system's base URL and `body` is sent as JSON. */
export interface CarrierSend {
  readonly method: CarrierHttpRequest['method'];
  readonly path: string;
  readonly body?: unknown;
  /** `application/json` when left out. */
  readonly accept?: string;
}

/** A {@link CarrierSend} whose usable answer is JSON of `schema`. */
export interface CarrierRequest<T> extends CarrierSend {
  readonly schema: z.ZodType<T>;
  readonly operation: AdapterOperation;
}

type RememberedRequest = Pick<CarrierSend, 'path' | 'body'> & { readonly method?: 'GET' | 'POST' };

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

/** The errors that say the carrier did nothing and stop the whole call: they are for the account, not one parcel. */
export const isAboutAccount = (error: unknown): boolean =>
  error instanceof CarrierAuthError || error instanceof CarrierRateLimitedError;

/** Whether `body` is a PDF, whatever its content type says. */
export const isPdf = (body: Uint8Array): boolean =>
  new TextDecoder().decode(body.subarray(0, PDF_MARK.length)) === PDF_MARK;

/** Requests to one carrier system for any of its accounts, paced, with every answer read the same way. */
export class CarrierApi {
  // shortcut: per process, move to Valkey if several workers together hit the carrier's limit
  private readonly kept = new Map<string, Kept>();
  private readonly reported = new WeakSet<Error>();

  constructor(private readonly options: CarrierApiOptions) {}

  /**
   * Sends one request, never repeated, and gives any answer that is not about the login, the pace or a carrier in
   * trouble: for an adapter to which a 404 or a 422 says something. {@link ask} is for all others.
   *
   * @throws {CarrierAuthError} or {CarrierRateLimitedError} when the carrier did nothing; the latter also, as `notSent`,
   * when it is not this account's turn for a while, or the carrier asked for a pause before.
   * @throws {CarrierUnavailableError} or {CarrierNoAnswerError} when it may have done what was asked.
   */
  async send(account: CarrierAccountView, request: CarrierSend, call: CarrierCall): Promise<CarrierHttpResponse> {
    const { system, headersOf, loginOf, pace } = this.options;
    const signIn = headersOf(account);
    const base = this.baseOf(account);
    // Of the host and the login too: another host, or new credentials, were not asked to wait.
    const login = hashOf(`${base} ${loginOf?.(account) ?? JSON.stringify(signIn)}`);
    const holdKey = `carrier-hold:${system}:${account.accountId}:${login}`;
    const { locked, retryAfterSeconds } = await pace.isLocked(holdKey);
    if (locked) throw putOff(retryAfterSeconds);
    await this.takeTurn(account.accountId, call.signal);
    const { method, path, body, accept = 'application/json' } = request;
    const response = await call.http.request(`${base}/${path}`, {
      method,
      headers: { accept, ...signIn, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    await this.refuseTrouble(response, holdKey);
    return response;
  }

  /**
   * {@link send} for an answer that is usable only as a 200 or 201 of the request's `schema`.
   *
   * @throws {CarrierAuthError} when the answer says the login is wrong.
   * @throws {CarrierNoAnswerError}, reported, for any other answer.
   */
  async ask<T>(account: CarrierAccountView, request: CarrierRequest<T>, call: CarrierCall): Promise<T> {
    const { status, body } = await this.send(account, request, call);
    const json = carrierJsonOf(body);
    if (this.options.isLoginRefused?.(json) === true) throw new CarrierAuthError();
    if (status !== HTTP_OK && status !== HTTP_CREATED) throw this.unreadable(request.operation, status);
    const answer = request.schema.safeParse(json);
    if (!answer.success) throw this.unreadable(request.operation, status);
    return answer.data;
  }

  /**
   * A read whose answer is kept for `ttlMs`, for this account, host and login only: no account sees another's. It is a GET
   * unless the carrier searches with a POST.
   */
  async remember<T>(
    account: CarrierAccountView,
    request: Omit<CarrierRequest<T>, 'method'> & { readonly method?: 'GET' | 'POST'; readonly ttlMs: number },
    call: CarrierCall,
  ): Promise<T> {
    const { ttlMs, method = 'GET', ...asked } = request;
    const key = this.keptKeyOf(account, { ...asked, method });
    const kept = this.kept.get(key);
    // The key holds the whole request, which is always read with the same schema.
    if (kept !== undefined && kept.until > this.options.now()) return kept.value as T;
    const value = await this.ask(account, { ...asked, method }, call);
    this.kept.delete(key);
    this.kept.set(key, { value, until: this.options.now() + ttlMs });
    const [oldest] = this.kept.keys();
    if (this.kept.size > CACHE_MAX_ENTRIES && oldest !== undefined) this.kept.delete(oldest);
    return value;
  }

  /** Drops an answer {@link remember} kept, so the next read asks the carrier again. */
  forget(account: CarrierAccountView, request: RememberedRequest): void {
    this.kept.delete(this.keptKeyOf(account, request));
  }

  private keptKeyOf(account: CarrierAccountView, { method = 'GET', path, body }: RememberedRequest): string {
    const login = hashOf(`${this.baseOf(account)} ${JSON.stringify(account.credentials)}`);
    const what = hashOf(`${method} ${path} ${JSON.stringify(body ?? null)}`);
    return `${account.accountId}:${login}:${what}`;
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
    if (status === HTTP_OK && isPdf(body)) return body;
    this.unreadable('labels', status);
    return null;
  }

  private baseOf(account: CarrierAccountView): string {
    const { baseUrl } = this.options;
    return typeof baseUrl === 'string' ? baseUrl : baseUrl(account);
  }

  /** Reports an answer that cannot be used and gives the error to throw for it. */
  unreadable(operation: AdapterOperation, status?: number): CarrierNoAnswerError {
    this.options.signals.problem({
      system: this.options.system,
      operation,
      problem: 'answer_unreadable',
      ...(status === undefined ? {} : { status }),
    });
    const error = new CarrierNoAnswerError();
    this.reported.add(error);
    return error;
  }

  /**
   * Tells of an error of `operation` that goes no further. A typed one was told of where it was made, or counted by the
   * breaker; anything else, such as our own database or an answer too large to read, is told here.
   */
  report(error: unknown, operation: AdapterOperation): void {
    if (!(error instanceof DomainError) || error instanceof CarrierAnswerTooLargeError) this.unreadable(operation);
  }

  /** Whether `error` is an answer that could not be used, from a carrier that is up. */
  isReported(error: unknown): boolean {
    return error instanceof Error && this.reported.has(error);
  }

  /** Throws for an answer about the pace, the login or a carrier in trouble; a pause it asks for is kept. */
  private async refuseTrouble({ status, headers }: CarrierHttpResponse, holdKey: string): Promise<void> {
    const { authStatuses = [HTTP_UNAUTHORIZED], pace, now } = this.options;
    if (status === HTTP_TOO_MANY) {
      const seconds = retryAfterOf(headers['retry-after'] ?? '', now());
      await pace.hold(holdKey, seconds);
      throw new CarrierRateLimitedError(seconds);
    }
    if (authStatuses.includes(status)) throw new CarrierAuthError();
    if (status >= HTTP_SERVER_ERROR) throw new CarrierUnavailableError();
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
}
