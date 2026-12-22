import type { CarrierAccountStatus, CarrierAccountView, TenantScope } from '@cod/shared';

/** An account ready for a carrier call, with what the caller checks around it (M4). Never log, return or enqueue one. */
export interface CarrierCallAccount extends CarrierAccountView {
  readonly status: CarrierAccountStatus;
  /** Of the credentials beside it: unchanged after a refused call, it proves the refused ones are still the saved ones. */
  readonly credentialsVersion: number;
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

/** The circuit breaker's shape (D103): a rejection of `work` is an outage, and an open one throws without calling it. */
export interface CallBreaker {
  withCircuitBreaker<T>(
    key: { readonly provider: string; readonly accountId: string },
    work: () => Promise<T>,
  ): Promise<T>;
}

/** A call that failed with something no adapter should throw; `error` is its class name, never its message. */
export interface CarrierCallFault {
  readonly accountId: string;
  readonly system: string;
  readonly error: string;
}

/** Where a fault is reported. */
export interface CarrierCallSignals {
  callFaulted(fault: CarrierCallFault): void;
}
