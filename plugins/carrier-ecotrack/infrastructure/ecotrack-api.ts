import { type CarrierApi, type CarrierApiOptions, type CarrierRequest, type CarrierSend, isPdf } from '@cod/plugin-carriers';
import {
  type CarrierAccountView,
  CarrierAuthError,
  type CarrierCall,
  type CarrierNoAnswerError,
  CarrierUnavailableError,
  carrierJsonOf,
} from '@cod/shared';
import type { z } from 'zod';
import { fieldErrorAnswer, isLoginRefused } from '../domain/answers';
import { TOKEN_FIELD } from '../domain/form';
import { type EcotrackSystem, originOf } from '../domain/systems';

const API_PATH = 'api/v1';
const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_INVALID = 422;

type Operation = CarrierRequest<unknown>['operation'];

/** One request and which answer of it is usable. */
export interface EcotrackRequest<T> extends CarrierSend {
  readonly schema: z.ZodType<T>;
  readonly operation: Operation;
  /** Only for the two requests whose docs demand the token there too (D5514); no log, error or span holds a URL. */
  readonly hasTokenInUrl?: boolean;
}

/** An answer, or the names of the fields the carrier refused (422), when it did nothing. */
export type EcotrackAnswer<T> =
  { readonly ok: true; readonly data: T } | { readonly ok: false; readonly fields: readonly string[] };

const tokenOf = ({ credentials }: CarrierAccountView): string => credentials[TOKEN_FIELD] ?? '';

/**
 * What the platform's client is told about one Ecotrack system: a bearer token, and the account's own address when the
 * merchant types it. What one server asked for, such as a pause, is not what another one asks for.
 */
export const ecotrackLoginOf = (settings: Pick<EcotrackSystem, 'origin' | 'requestRates'>) =>
  ({
    requestRates: settings.requestRates,
    baseUrl: (account) => {
      const origin = originOf(settings, account.config);
      if (origin === null) throw new CarrierUnavailableError();
      return `${origin}/${API_PATH}`;
    },
    headersOf: (account) => ({ authorization: `Bearer ${tokenOf(account)}` }),
    loginOf: (account) => JSON.stringify([tokenOf(account), originOf(settings, account.config)]),
  }) satisfies Pick<CarrierApiOptions, 'baseUrl' | 'requestRates' | 'headersOf' | 'loginOf'>;

/** The platform's client with Ecotrack's own ways: refused fields in a 422, and a refused token under any status. */
export class EcotrackApi {
  constructor(private readonly http: CarrierApi) {}

  /**
   * Sends one request, never repeated; it throws as {@link CarrierApi.send} does, and `CarrierNoAnswerError` for an
   * answer that is neither usable nor a refusal.
   */
  async ask<T>(
    account: CarrierAccountView,
    { schema, operation, hasTokenInUrl = false, path, ...sent }: EcotrackRequest<T>,
    call: CarrierCall,
  ): Promise<EcotrackAnswer<T>> {
    const token = `${path.includes('?') ? '&' : '?'}api_token=${encodeURIComponent(tokenOf(account))}`;
    const { status, body } = await this.http.send(
      account,
      { ...sent, path: hasTokenInUrl ? `${path}${token}` : path },
      call,
    );
    const json = carrierJsonOf(body);
    if (isLoginRefused(json)) throw new CarrierAuthError();
    if (![HTTP_OK, HTTP_CREATED, HTTP_INVALID].includes(status)) throw this.unreadable(operation, status);
    const answer = schema.safeParse(json);
    if (answer.success) return { ok: true, data: answer.data };
    const refusal = status === HTTP_INVALID ? fieldErrorAnswer.safeParse(json) : undefined;
    if (refusal?.success !== true) throw this.unreadable(operation, status);
    return { ok: false, fields: Object.keys(refusal.data.errors) };
  }

  /** {@link CarrierApi.remember}. */
  remember<T>(
    account: CarrierAccountView,
    request: Omit<CarrierRequest<T>, 'method'> & { readonly ttlMs: number },
    call: CarrierCall,
  ): Promise<T> {
    return this.http.remember(account, request, call);
  }

  /** The PDF of a request, or null, reported, when the answer is none. */
  async fetchPdf(account: CarrierAccountView, path: string, call: CarrierCall): Promise<Uint8Array | null> {
    const { status, body } = await this.http.send(account, { method: 'GET', path }, call);
    if (status === HTTP_OK && isPdf(body)) return body;
    if (isLoginRefused(carrierJsonOf(body))) throw new CarrierAuthError();
    this.unreadable('labels', status);
    return null;
  }

  /** {@link CarrierApi.unreadable}. */
  unreadable(operation: Operation, status?: number): CarrierNoAnswerError {
    return this.http.unreadable(operation, status);
  }
}
