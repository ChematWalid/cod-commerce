import type { ChallengeOutcome, IntakeHoldReason } from '@cod/shared';
import type { IntakeClient, IntakeScope, IntakeScreening } from '../intake';

/**
 * The checks of a submit (D3404, D3442): the client buckets and Turnstile before its token is verified, the shared
 * store bucket after. Neither ever refuses: an over-limit bucket or a failed challenge becomes a hold reason,
 * anything else a signal (D3410, D3413).
 */
export interface IntakeGuardsPort {
  /** Counts the submit in the (store, device) and (store, IP) buckets; answers the buckets that are over. */
  consumeClientBuckets(
    scope: IntakeScope,
    deviceId: string,
    client: IntakeClient,
  ): Promise<readonly IntakeHoldReason[]>;

  /** Counts the submit in the store bucket; answers its hold reason when it is over. */
  consumeStoreBucket(scope: IntakeScope): Promise<readonly IntakeHoldReason[]>;

  /** Asks Turnstile about the submit's token, if any. */
  challenge(scope: IntakeScope, turnstileToken: string | undefined): Promise<IntakeScreening>;
}

/**
 * The intake buckets (D3410, D3442): one token from the (store, device) and (store, IP) buckets of every submit, and
 * one from the shared store bucket only for a submit nothing else holds and whose token verified, so a flood of
 * forged submits cannot drain the store's bucket. The (store, IP) bucket falls back to the signer when the signed
 * request names no valid client address (D3444). Never throws a 429.
 */
export interface IntakeBucketsPort {
  /** Takes from the client's buckets; answers the hold reason of every one that was already empty. */
  consumeClient(scope: IntakeScope, deviceId: string, client: IntakeClient): Promise<readonly IntakeHoldReason[]>;

  /** Takes from the store bucket; answers its hold reason when it was already empty. */
  consumeStore(scope: IntakeScope): Promise<readonly IntakeHoldReason[]>;
}

/** Turnstile's server-side check of a `cod_submit` token (D3412). */
export interface IntakeChallengePort {
  /** False while `TURNSTILE_ENABLED` is off: no token is checked and every intake records `TURNSTILE_DISABLED`. */
  readonly enabled: boolean;
  /** Checks `token` against the challenge page's host, the `cod_submit` action and `storeId` as its `cdata`. */
  verify(token: string, storeId: string): Promise<ChallengeOutcome>;
}
