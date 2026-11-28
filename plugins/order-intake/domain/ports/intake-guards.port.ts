import type { IntakeHoldReason } from '@cod/shared';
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
