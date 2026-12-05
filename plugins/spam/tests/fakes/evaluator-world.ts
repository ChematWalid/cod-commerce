import {
  type IntakeHoldReason,
  type PublicOrderDraft,
  type SpamGateInput,
  type SpamLevel,
  type SpamRuleView,
  toBusinessId,
  toStoreId,
} from '@cod/shared';
import type { BuyerStanding } from '../../application/ports/buyer-standing.port';
import type { VelocitySubmit } from '../../application/ports/device-velocity.port';
import type { RuleMatchAction } from '../../application/ports/spam-signals.port';
import { SpamEvaluator, type SpamEvaluatorPorts } from '../../application/spam-evaluator';
import type { VelocityCounts } from '../../domain/held-device';
import type { DeviceVelocity } from '../../domain/rules/velocity-windows';

export const TENANT = { businessId: toBusinessId('9101') };
const STORE = toStoreId('9201');
export const DEVICE = '0b6f4c1e-7d1a-4c55-9a43-5f2a3c0e9b11';
export const RECEIVED_AT = new Date('2026-12-01T10:00:00Z');
const UA = 'Mozilla/5.0 (Linux; Android 14; SM-A145F) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36';
export const ONE_SUBMIT: VelocityCounts = { submissions24h: 1, phones24h: 1, wilayas24h: 1 };

/** A draft by `name` on `phone` (E.164), one unit to wilaya 16, from {@link DEVICE} with {@link UA}. */
export const aDraft = (name = 'Amina Buyer', phone = '+213555123456'): PublicOrderDraft => ({
  quoteToken: 'token',
  stopdesk: false,
  codes: [],
  deviceId: DEVICE,
  pageMs: 15_000,
  formMs: 9_000,
  overweightFeeShown: 0,
  orderClient: { name, phone, provinceCode: '16', townOns: '1601' },
  orderItems: [{ variantId: '1', quantity: 1 }],
  userAgent: UA,
});

export const inputOf = (draft: PublicOrderDraft, holdReasons: readonly IntakeHoldReason[] = []): SpamGateInput => ({
  scope: { ...TENANT, storeId: STORE },
  draft,
  holdReasons,
  signals: [],
  clientIp: '198.51.100.7',
  receivedAt: RECEIVED_AT,
});

/** What the fakes answer: the buyer's standing, the store level (none stored by default), velocity and rules. */
export interface World {
  readonly standing?: BuyerStanding;
  readonly level?: SpamLevel | null;
  readonly counts?: VelocityCounts | null;
  /** The device's counts in the rule windows; one each by default. */
  readonly windows?: DeviceVelocity['windows'];
  /** The store's rules in order, or `null` when they cannot be read; none by default. */
  readonly rules?: readonly SpamRuleView[] | null;
  /** The signals the evaluator counts rule matches on; a recorder of `matched` by default. */
  readonly signals?: SpamEvaluatorPorts['signals'];
}

const ONE_EACH: DeviceVelocity['windows'] = {
  device_orders: { '1h': 1, '6h': 1, '24h': 1, '7d': 1 },
  device_phones: { '1h': 1, '6h': 1, '24h': 1, '7d': 1 },
};

/** An evaluator over fakes answering `world`; `recorded` keeps every velocity submit, `matched` every rule match. */
export function evaluatorIn(world: World = {}): {
  evaluator: SpamEvaluator;
  recorded: VelocitySubmit[];
  matched: RuleMatchAction[];
} {
  const recorded: VelocitySubmit[] = [];
  const matched: RuleMatchAction[] = [];
  const evaluator = new SpamEvaluator({
    standing: { standingOf: () => Promise.resolve(world.standing ?? 'none') },
    settings: { levelOf: () => Promise.resolve(world.level ?? null) },
    velocity: {
      record: (_scope, submit) => {
        recorded.push(submit);
        const counts = world.counts === undefined ? ONE_SUBMIT : world.counts;
        return Promise.resolve(counts === null ? null : { counts, windows: world.windows ?? ONE_EACH });
      },
    },
    rules: { rulesOf: () => Promise.resolve(world.rules === undefined ? [] : world.rules) },
    signals: world.signals ?? {
      ruleMatched: (action) => {
        matched.push(action);
      },
    },
  });
  return { evaluator, recorded, matched };
}
