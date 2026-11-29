import type { ChallengeOutcome, IntakeHoldReason, IntakeSignalFlag } from '@cod/shared';
import type { IntakeClient, IntakeScope, IntakeScreening } from '../domain/intake';
import type { IntakeBucketsPort, IntakeChallengePort, IntakeGuardsPort } from '../domain/ports/intake-guards.port';

/** What the screening counts and asks through. */
export interface IntakeSignalsPorts {
  readonly buckets: IntakeBucketsPort;
  readonly challenge: IntakeChallengePort;
}

const signal = (flag: IntakeSignalFlag): IntakeScreening => ({ holdReasons: [], signals: [flag] });
const hold = (reason: IntakeHoldReason): IntakeScreening => ({ holdReasons: [reason], signals: [] });
const NOTHING: IntakeScreening = { holdReasons: [], signals: [] };

/** What each Turnstile outcome makes of the intake (D3413): only a failed token holds it. */
const SCREENING_BY_OUTCOME: Readonly<Record<ChallengeOutcome, IntakeScreening>> = {
  passed: NOTHING,
  failed: hold('TURNSTILE_FAILED'),
  unavailable: signal('TURNSTILE_UNAVAILABLE'),
};

/**
 * The intake's screening (D3410, D3413, D3442): the buckets and Turnstile, turned into hold reasons and signals. It never
 * refuses: an over-limit bucket or a failed token holds the intake; an outage, a missing token or a disabled challenge
 * is only recorded for the spam review, so a Cloudflare outage or an in-app webview never loses an order.
 */
export class IntakeSignalsService implements IntakeGuardsPort {
  constructor(private readonly ports: IntakeSignalsPorts) {}

  consumeClientBuckets(
    scope: IntakeScope,
    deviceId: string,
    client: IntakeClient,
  ): Promise<readonly IntakeHoldReason[]> {
    return this.ports.buckets.consumeClient(scope, deviceId, client);
  }

  consumeStoreBucket(scope: IntakeScope): Promise<readonly IntakeHoldReason[]> {
    return this.ports.buckets.consumeStore(scope);
  }

  async challenge(scope: IntakeScope, turnstileToken: string | undefined): Promise<IntakeScreening> {
    const { challenge } = this.ports;
    if (!challenge.enabled) return signal('TURNSTILE_DISABLED');
    if (turnstileToken === undefined) return signal('TURNSTILE_MISSING');
    // The token is bound to the store it was issued on (D3412): another store's token fails.
    return SCREENING_BY_OUTCOME[await challenge.verify(turnstileToken, scope.storeId)];
  }
}
