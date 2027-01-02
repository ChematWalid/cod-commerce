import type { CarrierAccountStatus, CarrierAccountView, TenantScope } from '@cod/shared';
import type { Silence } from '../silence';

/** An account ready for a carrier call, with what the caller checks around it (M4). Never log, return or enqueue one. */
export interface CarrierCallAccount extends CarrierAccountView {
  readonly status: CarrierAccountStatus;
  /** Of the credentials beside it: unchanged after a refused call, it proves the refused ones are still the saved ones. */
  readonly credentialsVersion: number;
  readonly silence: Silence;
}

/** The accounts a call is made for. */
export interface CallAccounts {
  /**
   * The scope's account with its credentials revealed, or null.
   *
   * @throws {CarrierAccountRefusalError} `account-changed` while it is being saved; the caller retries later.
   * @throws {CarrierFieldsError} naming the credentials that can no longer be decrypted, until they are typed again.
   */
  forCall(scope: TenantScope, accountId: string): Promise<CarrierCallAccount | null>;
}

/** Whether the scope's business may still act: a suspended one makes no carrier call. */
export interface ActiveBusinesses {
  isActive(scope: TenantScope): Promise<boolean>;
}

/** The token bucket of an account (D5114): the rate limiter's shape, with a rule from the catalogue. */
export interface CallLimiter {
  consumeRule(
    rule: { readonly capacity: number; readonly windowSeconds: number; readonly outage: 'open' },
    key: string,
  ): Promise<{ readonly allowed: boolean; readonly retryAfterSeconds: number }>;
}

/** The circuit breaker's shape (D103): a rejection of `work` is an outage unless it `isNeutral`, and an open one throws without calling it. */
export interface CallBreaker {
  withCircuitBreaker<T>(
    key: { readonly provider: string; readonly accountId: string },
    work: () => Promise<T>,
    isNeutral?: (error: unknown) => boolean,
  ): Promise<T>;
}

/** A call that failed with something no adapter should throw; `error` is its class name, never its message. */
export interface CarrierCallFault {
  readonly accountId: string;
  readonly system: string;
  readonly error: string;
}

/** Which account a call signal is about: ids and the catalogue key. */
export interface CarrierCallRef {
  readonly businessId: string;
  readonly accountId: string;
  readonly system: string;
}

/** As much of a call's answer as its signal needs. */
export type CarrierCallOutcome =
  { readonly ok: true } | { readonly ok: false; readonly failure: { readonly kind: string } };

/** Where the calls report what they did; no call but {@link calling} may throw. */
export interface CarrierCallSignals {
  callFaulted(fault: CarrierCallFault): void;
  /** Runs one request to the carrier in its span and times it; a throw of `work` comes through. */
  calling<T extends CarrierCallOutcome>(system: string, work: () => Promise<T>): Promise<T>;
  /** A call was refused because the account's breaker is open. */
  breakerOpen(call: CarrierCallRef): void;
  /** The carrier refused the saved credentials, and the account is now marked so. */
  authFailed(call: CarrierCallRef): void;
}
