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
import { fieldErrorAnswer, isLoginRefused, jsonOf } from '../domain/answers';
import { CACHE_MAX_ENTRIES, HOLD_DEFAULT_SECONDS, HOLD_MAX_SECONDS, PACE_MAX_WAIT_MS } from '../domain/constants';
import { TOKEN_FIELD } from '../domain/form';
import type { RequestPace } from '../domain/ports/request-pace.port';
import type { EcotrackSignals, Operation } from '../domain/ports/signals.port';
import { type EcotrackSystem, originOf } from '../domain/systems';

const SECOND_MS = 1_000;
const API_PATH = 'api/v1';
const PDF_MARK = '%PDF-';
const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_UNAUTHORIZED = 401;
const HTTP_INVALID = 422;
const HTTP_TOO_MANY = 429;
const HTTP_SERVER_ERROR = 500;

/** What {@link EcotrackApi} works with. */
export interface EcotrackApiOptions extends Pick<EcotrackSystem, 'origin' | 'requestRates'> {
  readonly system: string;
  readonly signals: EcotrackSignals;
  readonly pace: RequestPace;
  readonly now: () => number;
  /** Waits between two requests; it ends early when the call does. */
  readonly wait?: (ms: number, signal: AbortSignal) => Promise<void>;
}

/** What is sent; `path` is under the account's own address. */
interface Sent {
  readonly method: 'GET' | 'POST' | 'DELETE';
  readonly path: string;
  readonly body?: unknown;
  /** Only for the two requests whose docs demand the token there too (D5514); no log, error or span holds a URL. */
  readonly hasTokenInUrl?: boolean;
}

/** One request and which answer of it is usable. */
export interface EcotrackRequest<T> extends Sent {
  readonly schema: z.ZodType<T>;
  readonly operation: Operation;
}

/** An answer, or the names of the fields the carrier refused (422), when it did nothing. */
export type EcotrackAnswer<T> =
  { readonly ok: true; readonly data: T } | { readonly ok: false; readonly fields: readonly string[] };

type RequestRate = EcotrackSystem['requestRates'][number];

interface Kept {
  readonly value: unknown;
  readonly until: number;
}

const hashOf = (text: string): string => createHash('sha256').update(text).digest('hex');
const tokenOf = ({ credentials }: CarrierAccountView): string => credentials[TOKEN_FIELD] ?? '';

/** It was not the request's turn, so it never left. */
const putOff = (seconds: number): CarrierRateLimitedError => new CarrierRateLimitedError(seconds, { notSent: true });

const waitFor = async (ms: number, signal: AbortSignal): Promise<void> => {
  await sleep(ms, undefined, { signal });
};

/** The seconds a `Retry-After` asks for, given in seconds or as a date. */
function retryAfterOf(value: string, now: number): number {
  const seconds = /^\d+$/.test(value) ? Number(value) : Math.ceil((Date.parse(value) - now) / SECOND_MS);
  return seconds > 0 ? Math.min(seconds, HOLD_MAX_SECONDS) : HOLD_DEFAULT_SECONDS;
}

/** Requests to the Ecotrack platform for any account of one system, paced, with every answer read the same way. */
export class EcotrackApi {
  // shortcut: per process, move to Valkey if several workers together hit the carrier's limit
  private readonly kept = new Map<string, Kept>();

  constructor(private readonly options: EcotrackApiOptions) {}

  /**
   * Sends one request, never repeated.
   *
   * @throws {CarrierAuthError} or {CarrierRateLimitedError} when the carrier did nothing; the latter also, as `notSent`,
   * when it is not this account's turn for a while, or the carrier asked for a pause before.
   * @throws {CarrierUnavailableError} or {CarrierNoAnswerError} when it may have done what was asked.
   */
  async ask<T>(
    account: CarrierAccountView,
    { schema, operation, ...sent }: EcotrackRequest<T>,
    call: CarrierCall,
  ): Promise<EcotrackAnswer<T>> {
    const { status, body } = await this.send(account, sent, call);
    const json = jsonOf(body);
    if (isLoginRefused(json)) throw new CarrierAuthError();
    if (status !== HTTP_OK && status !== HTTP_CREATED && status !== HTTP_INVALID) throw this.unreadable(operation, status);
    const answer = schema.safeParse(json);
    if (answer.success) return { ok: true, data: answer.data };
    const refusal = status === HTTP_INVALID ? fieldErrorAnswer.safeParse(json) : undefined;
    if (refusal?.success !== true) throw this.unreadable(operation, status);
    return { ok: false, fields: Object.keys(refusal.data.errors) };
  }

  /** A GET whose answer is kept for `ttlMs`, for this account, login and address only: no account sees another's. */
  async remember<T>(
    account: CarrierAccountView,
    request: Pick<EcotrackRequest<T>, 'path' | 'schema' | 'operation'> & { readonly ttlMs: number },
    call: CarrierCall,
  ): Promise<T> {
    const { ttlMs, ...asked } = request;
    const key = `${this.loginKeyOf(account)}:${asked.path}`;
    const kept = this.kept.get(key);
    // The key holds the path, which is always read with the same schema.
    if (kept !== undefined && kept.until > this.options.now()) return kept.value as T;
    const answer = await this.ask(account, { ...asked, method: 'GET' }, call);
    if (!answer.ok) throw this.unreadable(asked.operation);
    this.kept.delete(key);
    this.kept.set(key, { value: answer.data, until: this.options.now() + ttlMs });
    const [oldest] = this.kept.keys();
    if (this.kept.size > CACHE_MAX_ENTRIES && oldest !== undefined) this.kept.delete(oldest);
    return answer.data;
  }

  /** The PDF of a request, or null, reported, when the answer is none. */
  async fetchPdf(account: CarrierAccountView, path: string, call: CarrierCall): Promise<Uint8Array | null> {
    const { status, body } = await this.send(account, { method: 'GET', path }, call);
    if (status === HTTP_OK && new TextDecoder().decode(body.subarray(0, PDF_MARK.length)) === PDF_MARK) return body;
    if (isLoginRefused(jsonOf(body))) throw new CarrierAuthError();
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

  /** The answer of a request the carrier did look at. */
  private async send(account: CarrierAccountView, sent: Sent, call: CarrierCall): Promise<CarrierHttpResponse> {
    const origin = originOf(this.options, account.config);
    if (origin === null) throw new CarrierUnavailableError();
    // Of the login too: new credentials are not the ones the carrier asked to wait.
    const holdKey = `carrier-hold:${this.options.system}:${this.loginKeyOf(account)}`;
    const { locked, retryAfterSeconds } = await this.options.pace.isLocked(holdKey);
    if (locked) throw putOff(retryAfterSeconds);
    await this.takeTurn(account.accountId, call.signal);
    const { method, path, body, hasTokenInUrl = false } = sent;
    const token = tokenOf(account);
    const suffix = hasTokenInUrl ? `${path.includes('?') ? '&' : '?'}api_token=${encodeURIComponent(token)}` : '';
    const response = await call.http.request(`${origin}/${API_PATH}/${path}${suffix}`, {
      method,
      headers: {
        accept: 'application/json',
        authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (response.status === HTTP_TOO_MANY) {
      const seconds = retryAfterOf(response.headers['retry-after'] ?? '', this.options.now());
      await this.options.pace.hold(holdKey, seconds);
      throw new CarrierRateLimitedError(seconds);
    }
    if (response.status === HTTP_UNAUTHORIZED) throw new CarrierAuthError();
    if (response.status >= HTTP_SERVER_ERROR) throw new CarrierUnavailableError();
    return response;
  }

  /** Names an account's login, never a credential: what one server said is not what another one says. */
  private loginKeyOf(account: CarrierAccountView): string {
    return `${account.accountId}:${hashOf(JSON.stringify([tokenOf(account), originOf(this.options, account.config)]))}`;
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
    for (let waited = 0; ; ) {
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
