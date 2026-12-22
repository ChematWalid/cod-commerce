import {
  CARRIER_ACCOUNT_ERROR_CODES,
  type CarrierAdapter,
  CarrierAuthError,
  type CarrierCall,
  CarrierNoAnswerError,
  CarrierRateLimitedError,
  CarrierUnavailableError,
  DomainError,
  type TenantScope,
} from '@cod/shared';
import { carrierSystemOf } from '../domain/catalogue';
import { CIRCUIT_OPEN_CODE, RATE_LIMITED_DEFAULT_DELAY_SECONDS } from '../domain/constants';
import type { CarrierAccountStore } from '../domain/ports/account-store.port';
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

/**
 * Why a call gave no value. After `unavailable` and `no_answer` the carrier may still have done what was asked (B1);
 * after any other it did nothing. `auth`: refused now or before, until the credentials are saved again. A later try can succeed for `rate_limited`, `bucket_empty`, `unavailable`, `no_answer`, `breaker_open` and
 * `account_changed`; it cannot, before someone acts, for the rest.
 */
export type CarrierCallFailure =
  | { readonly kind: 'rate_limited' | 'bucket_empty'; readonly retryAfterSeconds: number }
  | {
      readonly kind:
        | 'auth'
        | 'unavailable'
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

/** The caller's own step failed: it says nothing about the carrier, so the breaker sees an answer and `call` throws. */
interface OwnStepFailure {
  readonly ok: false;
  readonly failure: { readonly kind: 'own_step' };
  readonly cause: unknown;
}

/**
 * What a caller's work throws when a step of its own failed (its database, its lease) and the carrier was not asked
 * after it. {@link CarrierCalls.call} throws the `cause`, and neither the breaker nor the metrics count an outage.
 */
export class OwnStepError extends Error {
  override readonly name = 'OwnStepError';

  constructor(override readonly cause: unknown) {
    super('A step of the caller failed');
  }
}

/** What a caller does with the carrier, once every gate let the call through. */
export type CarrierWork<T> = (adapter: CarrierAdapter, account: CarrierCallAccount, call: CarrierCall) => Promise<T>;

/** What {@link CarrierCalls} works with. */
export interface CarrierCallPorts {
  readonly adapters: Pick<CarrierAdapterRegistry, 'find'>;
  readonly businesses: ActiveBusinesses;
  readonly accounts: CallAccounts;
  readonly store: Pick<CarrierAccountStore, 'lock' | 'update'>;
  readonly transactions: ScopedTransactions;
  readonly limiter: CallLimiter;
  readonly breaker: CallBreaker;
  readonly signals: CarrierCallSignals;
  readonly settings: CallSettings;
}

type Refused = Extract<CarrierCallResult<never>, { ok: false }>;
type PlainKind = Exclude<CarrierCallFailure['kind'], 'rate_limited' | 'bucket_empty'>;

const refused = (kind: PlainKind): Refused => ({ ok: false, failure: { kind } });
const refusedFor = (kind: 'rate_limited' | 'bucket_empty', retryAfterSeconds: number): Refused => ({
  ok: false,
  failure: { kind, retryAfterSeconds },
});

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
    const ask = (): Promise<CarrierCallResult<T> | OwnStepFailure> =>
      this.ports.signals.calling(adapter.system, () => this.answerOf((call) => work(adapter, account, call)));
    const result = await this.guarded(scope, account, { adapter, ask });
    if ('cause' in result) throw result.cause;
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
    {
      adapter: { capabilities, system },
      ask,
    }: { adapter: CarrierAdapter; ask: () => Promise<CarrierCallResult<T> | OwnStepFailure> },
  ): Promise<CarrierCallResult<T> | OwnStepFailure> {
    try {
      if (!capabilities.usesNetwork) return await ask();
      return await this.ports.breaker.withCircuitBreaker({ provider: system, accountId }, ask);
    } catch (error: unknown) {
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
      if (!(error instanceof CarrierRateLimitedError)) throw error;
      return refusedFor('rate_limited', error.retryAfterSeconds ?? RATE_LIMITED_DEFAULT_DELAY_SECONDS);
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
