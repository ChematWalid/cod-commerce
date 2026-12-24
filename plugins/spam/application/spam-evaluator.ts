import {
  type HoldReason,
  type SpamGateInput,
  type SpamGateVerdict,
  spamHoldsAt,
  type SpamLevel,
  type SpamSample,
  type TenantScope,
} from '@cod/shared';
import { DEFAULT_SPAM_LEVEL } from '../domain/constants';
import { heldDeviceOf, type VelocityCounts } from '../domain/held-device';
import { evaluateRules, NO_RULE_VERDICT, type RuleVerdict } from '../domain/rules/evaluate';
import { ruleSubjectOf } from '../domain/rules/subject';
import type { DeviceVelocity } from '../domain/rules/velocity-windows';
import type { BuyerStandingPort } from './ports/buyer-standing.port';
import type { DeviceVelocityPort } from './ports/device-velocity.port';
import type { SpamLevelPort } from './ports/spam-level.port';
import type { SpamRulesPort } from './ports/spam-rules.port';
import type { SpamSignals } from './ports/spam-signals.port';

/** What the evaluator reads through. */
export interface SpamEvaluatorPorts {
  readonly standing: BuyerStandingPort;
  readonly settings: SpamLevelPort;
  readonly velocity: DeviceVelocityPort;
  readonly rules: SpamRulesPort;
  readonly signals: Pick<SpamSignals, 'ruleMatched'>;
}

/** The counts a submit is weighed with while velocity is unavailable: none, so velocity never holds (D4503). */
const NO_COUNTS: VelocityCounts = { submissions24h: 0, phones24h: 0, wilayas24h: 0 };

const REJECT: SpamGateVerdict = { verdict: 'reject' };
const ACCEPT: SpamGateVerdict = { verdict: 'accept' };

const ruleReason = (ruleId: string): HoldReason => ({ code: 'RULE', params: { ruleId } });

/** Accepts, with the risk of the Flag rules that matched (D4605). */
const acceptFlagged = (flaggedBy: readonly string[]): SpamGateVerdict =>
  flaggedBy.length === 0
    ? ACCEPT
    : { verdict: 'accept', risk: { level: 'suspicious', reasons: flaggedBy.map(ruleReason) } };

/** The engine's own reasons (D4603): Always accept drops the built-in ones, To Spam adds `RULE` at any level. */
function ownReasonsOf(level: SpamLevel, sample: SpamSample, decided: RuleVerdict['decided']): HoldReason[] {
  if (decided?.action === 'accept') return [];
  const builtIn = spamHoldsAt(level, sample);
  return decided?.action === 'spam' ? [...builtIn, ruleReason(decided.ruleId)] : builtIn;
}

/**
 * The spam engine's verdict on one verified submit (D4504, D4505, D4514, D4603). A blocked number or device is refused
 * first (nothing written), even one also allowed or trusted (D4518); a never-hold number or trusted device is then
 * accepted before any rule of its own or of the merchant. Otherwise the device's velocity is counted, the store's
 * rules run in order and its level weighs the built-in reasons: a To Spam rule holds with `RULE` at any level, Always
 * accept drops the built-in reasons, Flag places the order with a risk unless something holds it. The screening's holds
 * (rate limits, Turnstile) always stand, even for an allowed buyer, at level Off or under Always accept: neither a typed
 * phone nor a rule may open the flood path.
 */
export class SpamEvaluator {
  constructor(private readonly ports: SpamEvaluatorPorts) {}

  async evaluate(tenant: TenantScope, input: SpamGateInput): Promise<SpamGateVerdict> {
    const { draft, holdReasons } = input;
    const screening: HoldReason[] = holdReasons.map((code) => ({ code }));
    const buyer = { phoneE164: draft.orderClient.phone, deviceKey: draft.deviceId };
    const standing = await this.ports.standing.standingOf(tenant, buyer);
    if (standing === 'blocked') return REJECT;
    if (standing === 'allowed')
      return screening.length === 0 ? ACCEPT : { verdict: 'hold', reasons: screening, device: null };
    const level = (await this.ports.settings.levelOf(tenant, input.scope.storeId)) ?? DEFAULT_SPAM_LEVEL;
    const velocity = await this.velocityOf(tenant, input);
    const counts = velocity?.counts ?? NO_COUNTS;
    const { decided, flaggedBy } = await this.rulesVerdictOf(tenant, input, velocity);
    const sample = { name: draft.orderClient.name, phoneE164: buyer.phoneE164, ...counts };
    const reasons = [...screening, ...ownReasonsOf(level, sample, decided)];
    if (reasons.length > 0) return { verdict: 'hold', reasons, device: heldDeviceOf(draft, counts) };
    return acceptFlagged(flaggedBy);
  }

  /** The device's counts with this submit, or `null` when velocity is unavailable (already logged, fail open). */
  private velocityOf(tenant: TenantScope, { draft, receivedAt }: SpamGateInput): Promise<DeviceVelocity | null> {
    return this.ports.velocity.record(tenant, {
      submitId: draft.quoteToken,
      deviceKey: draft.deviceId,
      phoneE164: draft.orderClient.phone,
      provinceCode: draft.orderClient.provinceCode,
      at: receivedAt,
    });
  }

  /** What the store's rules say of the submit; nothing when they cannot be read (already logged, fail open). */
  private async rulesVerdictOf(
    tenant: TenantScope,
    { scope, draft }: SpamGateInput,
    velocity: DeviceVelocity | null,
  ): Promise<RuleVerdict> {
    const rules = await this.ports.rules.rulesOf(tenant, scope.storeId);
    if (rules === null || rules.length === 0) return NO_RULE_VERDICT;
    const verdict = evaluateRules(rules, ruleSubjectOf(draft, velocity?.windows ?? null));
    this.countMatches(verdict);
    return verdict;
  }

  private countMatches({ decided, flaggedBy }: RuleVerdict): void {
    flaggedBy.forEach(() => {
      this.ports.signals.ruleMatched('flag');
    });
    if (decided !== null) this.ports.signals.ruleMatched(decided.action === 'spam' ? 'to_spam' : 'accept');
  }
}
