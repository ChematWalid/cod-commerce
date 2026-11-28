import type { ChallengeOutcome, IntakeHoldReason } from '@cod/shared';
import type { IntakeScope, IntakeScreening } from '../intake';

/**
 * The checks every submit passes before its token is verified (D3404): the intake buckets and Turnstile. Neither
 * ever refuses: an over-limit bucket or a failed challenge becomes a hold reason, anything else a signal (D3410,
 * D3413).
 */
export interface IntakeGuardsPort {
  /** Counts the submit in the device, (store, IP) and store buckets; answers the buckets that are over. */
  consumeBuckets(scope: IntakeScope, deviceId: string, clientIp: string | null): Promise<readonly IntakeHoldReason[]>;

  /** Asks Turnstile about the submit's token, if any. */
  challenge(scope: IntakeScope, turnstileToken: string | undefined): Promise<IntakeScreening>;
}

/**
 * The intake buckets (D3410): one token from the (store, device), (store, IP) and store buckets. The (store, IP)
 * bucket is skipped when the signed request names no client address. Never throws a 429.
 */
export interface IntakeBucketsPort {
  /** Answers the hold reason of every bucket that was already empty. */
  consume(scope: IntakeScope, deviceId: string, clientIp: string | null): Promise<readonly IntakeHoldReason[]>;
}

/** Turnstile's server-side check of a `cod_submit` token (D3412). */
export interface IntakeChallengePort {
  /** False while `TURNSTILE_ENABLED` is off: no token is checked and every intake records `TURNSTILE_DISABLED`. */
  readonly enabled: boolean;
  /** Checks `token` against the challenge page's host, the `cod_submit` action and `storeId` as its `cdata`. */
  verify(token: string, storeId: string): Promise<ChallengeOutcome>;
}
