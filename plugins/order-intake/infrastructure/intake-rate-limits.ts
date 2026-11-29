import {
  canonicalClientAddress,
  INTERNAL_CLIENT_KEY_PREFIX,
  RateLimiter,
  type RateLimitPolicyName,
} from '@cod/plugin-rate-limit';
import type { IntakeHoldReason } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { INTAKE_BUCKET_HOLD_REASONS } from '../domain/constants';
import type { IntakeClient, IntakeScope } from '../domain/intake';
import type { IntakeBucketsPort } from '../domain/ports/intake-guards.port';

/** One bucket a submit is counted in: its policy, its key and the hold reason when it is empty. */
interface IntakeBucket {
  readonly policy: RateLimitPolicyName;
  readonly key: string;
  readonly reason: IntakeHoldReason;
}

/**
 * Who the (store, IP) bucket counts (D3443, D3444): the canonical client address, as the platform limiter keys it (an
 * IPv6 client by its /64), else the signer, as `ClientIpResolver` keys a signed call that names no buyer. Never
 * skipped: with only the client-chosen device id left, one client rotating it would never be held, and every forged
 * token it sent would be re-quoted (D3439).
 */
const ipKeyOf = (client: IntakeClient): string =>
  (client.ip === null ? null : canonicalClientAddress(client.ip)) ?? `${INTERNAL_CLIENT_KEY_PREFIX}${client.signer}`;

/** The client buckets of one submit (D3410); every key starts with the store, so stores never share a bucket. */
const clientBucketsOf = (scope: IntakeScope, deviceId: string, client: IntakeClient): IntakeBucket[] => [
  {
    policy: 'storefront-intake-device',
    key: `${scope.storeId}:${deviceId}`,
    reason: INTAKE_BUCKET_HOLD_REASONS.device,
  },
  {
    policy: 'storefront-intake-ip',
    key: `${scope.storeId}:${ipKeyOf(client)}`,
    reason: INTAKE_BUCKET_HOLD_REASONS.ip,
  },
];

/** The store's own bucket, shared by every buyer of the store (D3410). */
const storeBucketOf = (scope: IntakeScope): IntakeBucket => ({
  policy: 'storefront-intake-store',
  key: scope.storeId,
  reason: INTAKE_BUCKET_HOLD_REASONS.store,
});

/**
 * {@link IntakeBucketsPort} over the platform's token buckets (D3410, D3442): a submit takes one token from each
 * bucket it is counted in, and an empty one becomes a hold reason, never a 429 (ADR 0008 L40). The policies fail open
 * while Valkey is down, so an outage never holds an order.
 */
@Injectable()
export class IntakeRateLimits implements IntakeBucketsPort {
  constructor(private readonly limiter: RateLimiter) {}

  consumeClient(scope: IntakeScope, deviceId: string, client: IntakeClient): Promise<readonly IntakeHoldReason[]> {
    return this.overOf(clientBucketsOf(scope, deviceId, client));
  }

  consumeStore(scope: IntakeScope): Promise<readonly IntakeHoldReason[]> {
    return this.overOf([storeBucketOf(scope)]);
  }

  private async overOf(buckets: readonly IntakeBucket[]): Promise<readonly IntakeHoldReason[]> {
    const decisions = await Promise.all(buckets.map(({ policy, key }) => this.limiter.consume(policy, key)));
    return buckets.filter((_bucket, index) => decisions[index]?.allowed === false).map(({ reason }) => reason);
  }
}
