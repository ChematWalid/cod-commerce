import {
  type HeldDevice,
  type HoldReason,
  type SpamGateInput,
  type SpamGateVerdict,
  spamHoldsAt,
  type TenantScope,
} from '@cod/shared';
import { DEFAULT_SPAM_LEVEL } from '../domain/constants';
import { heldDeviceOf, type VelocityCounts } from '../domain/held-device';
import type { BuyerStandingPort } from './ports/buyer-standing.port';
import type { DeviceVelocityPort } from './ports/device-velocity.port';
import type { SpamLevelPort } from './ports/spam-level.port';

/** What the evaluator reads through. */
export interface SpamEvaluatorPorts {
  readonly standing: BuyerStandingPort;
  readonly settings: SpamLevelPort;
  readonly velocity: DeviceVelocityPort;
}

/** The counts a submit is weighed with while velocity is unavailable: none, so velocity never holds (D4503). */
const NO_COUNTS: VelocityCounts = { submissions24h: 0, phones24h: 0, wilayas24h: 0 };

const REJECT: SpamGateVerdict = { verdict: 'reject' };

/** Holds for `reasons` when there are any, else accepts. */
const verdictOf = (reasons: readonly HoldReason[], device: HeldDevice | null): SpamGateVerdict =>
  reasons.length === 0 ? { verdict: 'accept' } : { verdict: 'hold', reasons, device };

/**
 * The spam engine's verdict on one verified submit (D4504, D4505, D4514). A blocked number or device is refused first
 * (nothing written), even one also allowed or trusted (D4518); a never-hold number or trusted device is then accepted
 * before any rule of its own. Otherwise the device's 24 h velocity is counted and the store's level weighs the
 * built-in reasons. The screening's holds (rate limits, Turnstile) always stand, even for an allowed buyer and at level Off: a typed phone must never open the flood path.
 */
export class SpamEvaluator {
  constructor(private readonly ports: SpamEvaluatorPorts) {}

  async evaluate(tenant: TenantScope, input: SpamGateInput): Promise<SpamGateVerdict> {
    const { draft, holdReasons } = input;
    const screening: HoldReason[] = holdReasons.map((code) => ({ code }));
    const buyer = { phoneE164: draft.orderClient.phone, deviceKey: draft.deviceId };
    const standing = await this.ports.standing.standingOf(tenant, buyer);
    if (standing === 'blocked') return REJECT;
    if (standing === 'allowed') return verdictOf(screening, null);
    const level = (await this.ports.settings.levelOf(tenant, input.scope.storeId)) ?? DEFAULT_SPAM_LEVEL;
    const counts = await this.countsOf(tenant, input);
    const builtIn = spamHoldsAt(level, { name: draft.orderClient.name, phoneE164: buyer.phoneE164, ...counts });
    return verdictOf([...screening, ...builtIn], heldDeviceOf(draft, counts));
  }

  /** The device's counts with this submit, or none when velocity is unavailable (already logged, fail open). */
  private async countsOf(tenant: TenantScope, { draft, receivedAt }: SpamGateInput): Promise<VelocityCounts> {
    const counts = await this.ports.velocity.record(tenant, {
      deviceKey: draft.deviceId,
      phoneE164: draft.orderClient.phone,
      provinceCode: draft.orderClient.provinceCode,
      at: receivedAt,
    });
    return counts ?? NO_COUNTS;
  }
}
