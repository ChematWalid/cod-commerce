import {
  CARRIER_ACCOUNT_ERROR_CODES,
  type CarrierAdapter,
  CarrierAuthError,
  type CarrierCall,
  CarrierInconclusiveError,
  CarrierNoAnswerError,
  CarrierRateLimitedError,
  CarrierUnavailableError,
  DomainError,
  type TenantScope,
} from '@cod/shared';
import { carrierSystemOf } from '../domain/catalogue';
import { CIRCUIT_OPEN_CODE, RATE_LIMITED_DEFAULT_DELAY_SECONDS, RETRY_AFTER_MAX_SECONDS } from '../domain/constants';
import type { CarrierAccountStore } from '../domain/ports/account-store.port';
import { silenceAfter } from '../domain/silence';
import type {
  ActiveBusinesses,
  CallAccounts,
  CallBreaker,
  CallLimiter,
  CarrierCallAccount,
  CarrierCallRef,
  CarrierCallSignals,
} from '../domain/ports/carrier-call.port';
import type { ScopedTransactions } from '../domain/ports/scoped-transactions.port';
import type { CarrierAdapterRegistry } from './adapter-registry';
import { answerWithin, type CallSettings } from './answer-within';
import { OwnStepError } from './own-step';
import { type ResponseWatch, watchedCall } from './response-watch';

/**
 * Why a call gave no value. After `unavailable` and `no_answer` the carrier may still have done what was asked (B1);
 * after any other it did nothing. `bucket_empty`: no try is used up, since nothing was asked, by us or by an adapter
 * that keeps a pace of its own (`notSent`). `auth`: refused now or before, until the credentials are saved again. A
 * later try can succeed for `rate_limited`, `bucket_empty`, `unavailable`, `no_answer`, `breaker_open` and
 * `account_changed`; it cannot, before someone acts, for the rest.
 */
export type CarrierCallFailure =
  | { readonly kind: 'rate_limited' | 'bucket_empty'; readonly retryAfterSeconds: number }
  /** `notSent`: the adapter only read from the carrier, so this one did nothing either. */
  | { readonly kind: 'unavailable'; readonly notSent?: true }
  | {
      readonly kind:
        | 'auth'
        | 'no_answer'
        | 'breaker_open'
        | 'account_changed'
        | 'account_missing'
        | 'credentials_unreadable'
        | 'business_suspended';
    };

/** What one call came to. */
export type CarrierCallResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly failure: CarrierCallFailure };

/** The caller's own step failed: it says nothing about the carrier, so no breaker counts it and `call` throws. */
interface OwnStepFailure {
  readonly ok: false;
  readonly failure: { readonly kind: 'own_step' };
  readonly cause: unknown;
}

/** What a caller does with the carrier, once every gate let the call through. */
export type CarrierWork<T> = (adapter: CarrierAdapter, account: CarrierCallAccount, call: CarrierCall) => Promise<T>;

/** What {@link CarrierCalls} works with. */
export interface CarrierCallPorts {
  readonly adapters: Pick<CarrierAdapterRegistry, 'find'>;
  readonly businesses: ActiveBusinesses;
  readonly accounts: CallAccounts;
  readonly store: Pick<CarrierAccountStore, 'lock' | 'update' | 'note'>;
  readonly transactions: ScopedTransactions;
  readonly limiter: CallLimiter;
  readonly breaker: CallBreaker;
  readonly signals: CarrierCallSignals;
  readonly settings: CallSettings;
  readonly now: () => Date;
}

type Refused = Extract<CarrierCallResult<never>, { ok: false }>;
type PlainKind = Exclude<CarrierCallFailure['kind'], 'rate_limited' | 'bucket_empty'>;

const refused = (kind: PlainKind): Refused => ({ ok: false, failure: { kind } });
const refusedFor = (kind: 'rate_limited' | 'bucket_empty', retryAfterSeconds: number): Refused => ({
  ok: false,
  failure: { kind, retryAfterSeconds },
});

/** An adapter did not get its turn: nothing about the carrier, so a breaker's probe stays for the next caller. */
class PutOffError extends Error {
  override readonly name = 'PutOffError';

  constructor(readonly answer: Refused) {
    super('The request was not sent');
  }
}

const isNeutral = (error: unknown): boolean => error instanceof OwnStepError || error instanceof PutOffError;

/** The failures of revealing an account that have a name here; anything else is a fault of ours. */
const UNREADY = new Map<string, PlainKind>([
  [CARRIER_ACCOUNT_ERROR_CODES.CHANGED, 'account_changed'],
  [CARRIER_ACCOUNT_ERROR_CODES.FIELDS_INVALID, 'credentials_unreadable'],
]);

/**
 * The one way to call a carrier for an account (P5.S1, "One carrier call"). It knows nothing of parcels or jobs: the
 * caller decides what to save and when to try again.
 */
export class CarrierCalls {
  constructor(private readonly ports: CarrierCallPorts) {}

  /**
   * Runs `work` against the carrier of `accountId`, or says why not. `work` starts only when the call is going ahead, so
   * that is where a caller records a started call. Workers only, never inside a transaction; a request handler may call
   * it for an adapter with `usesNetwork: false`. A fault of our own (the database, an {@link OwnStepError}) is thrown,
   * not answered.
   */
  async call<T>(scope: TenantScope, accountId: string, work: CarrierWork<T>): Promise<CarrierCallResult<T>> {
    if (!(await this.ports.businesses.isActive(scope))) return refused('business_suspended');
    const account = await this.accountOf(scope, accountId);
    if ('ok' in account) return account;
    const adapter = this.ports.adapters.find(account.system);
    if (adapter === undefined) return refused('account_missing');
    if (account.status === 'auth_failed') return refused('auth');
    // Before the breaker: an empty bucket must not use up its only probe.
    const empty = await this.emptyBucketOf(adapter, accountId);
    if (empty !== null) return empty;
    const watch: ResponseWatch = { hasResponse: false };
    const ask = async (): Promise<CarrierCallResult<T>> => {
      const answer = await this.ports.signals.calling(adapter.system, () =>
        this.answerOf((call) => work(adapter, account, watchedCall(call, watch))),
      );
      if ('cause' in answer) throw new OwnStepError(answer.cause);
      if (!answer.ok && answer.failure.kind === 'bucket_empty') throw new PutOffError(answer);
      return answer;
    };
    const result = await this.guarded(scope, account, { adapter, ask });
    if (adapter.capabilities.usesNetwork) await this.noteSilence(scope, account, { result, ...watch });
    if (!result.ok && result.failure.kind === 'auth') await this.markRefused(scope, account, adapter.system);
    return result;
  }

  private async accountOf(scope: TenantScope, accountId: string): Promise<CarrierCallAccount | Refused> {
    try {
      return (await this.ports.accounts.forCall(scope, accountId)) ?? refused('account_missing');
    } catch (error: unknown) {
      const kind = error instanceof DomainError ? UNREADY.get(error.code) : undefined;
      if (kind === undefined) throw error;
      return refused(kind);
    }
  }

  private async emptyBucketOf({ capabilities, system }: CarrierAdapter, accountId: string): Promise<Refused | null> {
    const rule = capabilities.usesNetwork ? carrierSystemOf(system)?.rateLimit : null;
    if (!rule) return null;
    const token = await this.ports.limiter.consumeRule({ ...rule, outage: 'open' }, `carrier:${accountId}`);
    return token.allowed ? null : refusedFor('bucket_empty', token.retryAfterSeconds);
  }

  private async guarded<T>(
    { businessId }: TenantScope,
    { accountId }: CarrierCallAccount,
    { adapter: { capabilities, system }, ask }: { adapter: CarrierAdapter; ask: () => Promise<CarrierCallResult<T>> },
  ): Promise<CarrierCallResult<T>> {
    try {
      if (!capabilities.usesNetwork) return await ask();
      return await this.ports.breaker.withCircuitBreaker({ provider: system, accountId }, ask, isNeutral);
    } catch (error: unknown) {
      if (error instanceof OwnStepError) throw error.cause;
      if (error instanceof PutOffError) return error.answer;
      if (error instanceof CarrierUnavailableError && error.notSent) {
        return { ok: false, failure: { kind: 'unavailable', notSent: true } };
      }
      return refused(this.outageOf(error, { businessId, accountId, system }));
    }
  }

  /** The carrier's answer; one that proves it is up is a value here, so the breaker counts outages only (M4). */
  private async answerOf<T>(ask: (call: CarrierCall) => Promise<T>): Promise<CarrierCallResult<T> | OwnStepFailure> {
    try {
      return { ok: true, value: await answerWithin(this.ports.settings, ask) };
    } catch (error: unknown) {
      if (error instanceof OwnStepError) return { ok: false, failure: { kind: 'own_step' }, cause: error.cause };
      if (error instanceof CarrierAuthError) return refused('auth');
      if (error instanceof CarrierInconclusiveError) return refused('no_answer');
      if (!(error instanceof CarrierRateLimitedError)) throw error;
      const seconds = error.retryAfterSeconds ?? RATE_LIMITED_DEFAULT_DELAY_SECONDS;
      // A hold may last a day; asking sooner sends nothing, and the login may have changed meanwhile.
      if (error.notSent) return refusedFor('bucket_empty', Math.min(seconds, RETRY_AFTER_MAX_SECONDS));
      return refusedFor('rate_limited', seconds);
    }
  }

  /** Anything unexpected counts as unanswered, since the request may be out; its message may quote a credential. */
  private outageOf(error: unknown, ref: CarrierCallRef): PlainKind {
    if (error instanceof CarrierUnavailableError) return 'unavailable';
    if (error instanceof CarrierNoAnswerError) return 'no_answer';
    if (error instanceof DomainError && error.code === CIRCUIT_OPEN_CODE) {
      this.ports.signals.breakerOpen(ref);
      return 'breaker_open';
    }
    const { accountId, system } = ref;
    this.ports.signals.callFaulted({ accountId, system, error: error instanceof Error ? error.name : 'unknown' });
    return 'no_answer';
  }

  private async noteSilence(
    scope: TenantScope,
    { accountId, system, silence, credentialsVersion }: CarrierCallAccount,
    { result, hasResponse }: ResponseWatch & { readonly result: CarrierCallResult<unknown> },
  ): Promise<void> {
    if (result.ok && !hasResponse) return;
    const next = silenceAfter(silence, result.ok ? null : result.failure, this.ports.now());
    if (next === null) return;
    const guard = next.silentSince === null ? {} : { credentialsVersion, unansweredAt: silence.unansweredAt };
    try {
      await this.ports.store.note(scope, accountId, next, guard);
    } catch (error: unknown) {
      this.ports.signals.callFaulted({ accountId, system, error: error instanceof Error ? error.name : 'unknown' });
    }
  }

  /** Only while the refused credentials are still the saved ones (M4). */
  private async markRefused(
    scope: TenantScope,
    { accountId, credentialsVersion }: CarrierCallAccount,
    system: string,
  ): Promise<void> {
    const marked = await this.ports.transactions.run(scope, async (tx) => {
      const saved = await this.ports.store.lock(tx, accountId);
      if (saved?.status !== 'active' || saved.credentialsVersion !== credentialsVersion) return false;
      await this.ports.store.update(tx, accountId, { status: 'auth_failed' });
      return true;
    });
    if (marked) this.ports.signals.authFailed({ businessId: scope.businessId, accountId, system });
  }
}
