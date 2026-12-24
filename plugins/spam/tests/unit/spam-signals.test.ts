import type { HoldReview, OperationContext } from '@cod/plugin-order-intake';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import {
  type SpamGateVerdict,
  type SpamRuleAction,
  type SpamRuleDraft,
  type SpamRuleView,
  type TenantScope,
  toStoreId,
} from '@cod/shared';
import { Logger, type RequestContext } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SpamCaller } from '../../application/held-orders.service';
import type { SpamRuleStore } from '../../application/ports/spam-rules.port';
import type { SpamEvaluator } from '../../application/spam-evaluator';
import { SpamRuleBacktestService } from '../../application/spam-rule-backtest.service';
import { SPAM_METRICS } from '../../domain/constants';
import { GateSpamRules } from '../../infrastructure/gate-spam-rules';
import { OrderIntakeHeldOrders } from '../../infrastructure/order-intake-held-orders.adapter';
import { SpamGateAdapter } from '../../infrastructure/spam-gate.adapter';
import { ValkeyDeviceVelocity } from '../../infrastructure/valkey-device-velocity';
import { aDraft, evaluatorIn, inputOf, TENANT } from '../fakes/evaluator-world';
import { FakeVelocityValkey } from '../fakes/fake-velocity-valkey';
import { countsOf, type Recorded, recordingSignals } from '../fakes/recording-signals';

const STORE = toStoreId('9201');
const PHONE = '+213555123456';
const HOLD_ID = '7300000000000000123';
const LABEL_KEYS = new Set(['verdict', 'reason', 'action', 'outcome']);
const ctx = {} as RequestContext;
const scope: TenantScope = new RequestTenantScope(ctx, TENANT.businessId);

let nextId = 7_300_000_000_000_000_000n;
const rule = (action: SpamRuleAction): SpamRuleView => {
  nextId += 1n;
  const conditions = [{ field: 'wilaya', op: 'in_list', value: [16] }] as SpamRuleView['conditions'];
  return { id: String(nextId), name: action, enabled: true, action, conditions, position: 0 };
};

/** No label names a business, store, rule, hold, device or phone: only the closed label keys, none holding an id. */
function expectClosedLabels(recorded: readonly Recorded[]): void {
  for (const { attributes } of recorded) {
    for (const [key, value] of Object.entries(attributes)) {
      expect(LABEL_KEYS.has(key), key).toBe(true);
      expect(String(value)).not.toMatch(/\d{4,}|\+213/);
    }
  }
}

const gateOver = (answer: () => Promise<SpamGateVerdict>) => {
  const { signals, recorded } = recordingSignals();
  const evaluator = { evaluate: answer } as unknown as SpamEvaluator;
  return { gate: new SpamGateAdapter(evaluator, signals), recorded };
};

describe('spam rule signals (issue 507)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('counts each matching rule by action: every Flag, then the deciding To Spam', async () => {
    // Arrange
    const { evaluator, matched } = evaluatorIn({ rules: [rule('flag'), rule('flag'), rule('spam'), rule('accept')] });

    // Act
    await evaluator.evaluate(TENANT, inputOf(aDraft()));

    // Assert
    expect(matched).toEqual(['flag', 'flag', 'to_spam']);
  });

  it('counts an Always accept match as accept', async () => {
    // Arrange
    const { evaluator, matched } = evaluatorIn({ rules: [rule('accept')] });

    // Act
    await evaluator.evaluate(TENANT, inputOf(aDraft()));

    // Assert
    expect(matched).toEqual(['accept']);
  });

  it('counts rules-read failures (fail open) and skipped rows, with closed labels and an id-only log', async () => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const { signals, recorded } = recordingSignals();
    const broken = { stamp: () => Promise.reject(new TypeError('boom')) } as unknown as SpamRuleStore;
    const stale = {
      stamp: () => Promise.resolve('s1'),
      list: () => Promise.resolve([{ ...rule('spam'), invalid: true }, rule('flag')]),
    } as unknown as SpamRuleStore;

    // Act
    const none = await new GateSpamRules(broken, signals).rulesOf(TENANT, STORE);
    const usable = await new GateSpamRules(stale, signals).rulesOf(TENANT, STORE);

    // Assert
    expect(none).toBeNull();
    expect(usable).toHaveLength(1);
    expect(countsOf(recorded, SPAM_METRICS.rulesUnavailable)).toEqual([[{}, 1]]);
    expect(countsOf(recorded, SPAM_METRICS.rulesInvalidRows)).toEqual([[{}, 1]]);
    expect(warn.mock.calls.map(([line]) => line).join()).not.toContain('boom');
  });

  it('counts a backtest that answers and one refused for the caller, each with its time', async () => {
    // Arrange
    const { signals, recorded } = recordingSignals();
    const service = new SpamRuleBacktestService({ recent: () => Promise.resolve([]) }, signals);
    const caller: SpamCaller = {
      scope: TENANT,
      activeStoreId: STORE,
      reach: { businessStores: [STORE], view: [STORE], manage: [STORE], viewPhone: [] },
    };
    const draft: SpamRuleDraft = { name: 'Big', enabled: true, action: 'spam', conditions: [] };

    // Act
    await service.check(caller, undefined, draft, new Date());
    await service.check(caller, '9299', draft, new Date()).catch(() => undefined);

    // Assert
    expect(countsOf(recorded, SPAM_METRICS.backtests)).toEqual([
      [{ outcome: 'ok' }, 1],
      [{ outcome: 'refused' }, 1],
    ]);
    expect(countsOf(recorded, SPAM_METRICS.backtestDuration)).toHaveLength(2);
  });
});

describe('spam gate signals (issue 507)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('counts a hold once, each of its reasons once, and times it', async () => {
    // Arrange
    const verdict: SpamGateVerdict = {
      verdict: 'hold',
      reasons: [{ code: 'JUNK_PHONE' }, { code: 'RULE', params: { ruleId: '7300000000000000001' } }],
      device: null,
    };
    const { gate, recorded } = gateOver(() => Promise.resolve(verdict));

    // Act
    await gate.evaluate(ctx as unknown as OperationContext, inputOf(aDraft('Amina Buyer', PHONE)));

    // Assert
    expect(countsOf(recorded, SPAM_METRICS.gateDecisions)).toEqual([[{ verdict: 'hold' }, 1]]);
    expect(countsOf(recorded, SPAM_METRICS.holdReasons)).toEqual([
      [{ reason: 'JUNK_PHONE' }, 1],
      [{ reason: 'RULE' }, 1],
    ]);
    expect(countsOf(recorded, SPAM_METRICS.gateDuration)).toHaveLength(1);
    expectClosedLabels(recorded);
  });

  it('counts a gate that throws as error and rethrows', async () => {
    // Arrange
    const { gate, recorded } = gateOver(() => Promise.reject(new Error('db down')));

    // Act
    const result = gate.evaluate(ctx as unknown as OperationContext, inputOf(aDraft()));

    // Assert
    await expect(result).rejects.toThrow('db down');
    expect(countsOf(recorded, SPAM_METRICS.gateDecisions)).toEqual([[{ verdict: 'error' }, 1]]);
  });

  it('counts velocity failing open', async () => {
    // Arrange
    vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const { signals, recorded } = recordingSignals();
    const valkey = new FakeVelocityValkey();
    valkey.down = true;
    const submit = {
      submitId: 'quote-1',
      deviceKey: 'd',
      phoneE164: PHONE,
      provinceCode: '16',
      at: new Date(),
    };

    // Act
    const counts = await new ValkeyDeviceVelocity(valkey, 'test', 'member-key', signals).record(TENANT, submit);

    // Assert
    expect(counts).toBeNull();
    expect(countsOf(recorded, SPAM_METRICS.velocityUnavailable)).toEqual([[{}, 1]]);
  });
});

describe('release and summary signals (issue 507)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const heldOver = (release: () => Promise<unknown>) => {
    const { signals, recorded } = recordingSignals();
    const review = { release } as unknown as HoldReview;
    return { held: new OrderIntakeHeldOrders(review, signals), recorded };
  };

  it('counts each release by outcome', async () => {
    // Arrange
    const { held, recorded } = heldOver(() => Promise.resolve({ kind: 'already_handled' }));

    // Act
    await held.release(scope, [STORE], HOLD_ID);

    // Assert
    expect(countsOf(recorded, SPAM_METRICS.releases)).toEqual([[{ outcome: 'already_handled' }, 1]]);
  });

  it('counts a release that throws as failed and logs its ids and error class only', async () => {
    // Arrange
    const error = vi.spyOn(Logger, 'error').mockImplementation(() => undefined);
    const { held, recorded } = heldOver(() => Promise.reject(new Error(`duplicate key ${PHONE}`)));

    // Act
    const result = held.release(scope, [STORE], HOLD_ID);

    // Assert
    await expect(result).rejects.toThrow();
    expect(countsOf(recorded, SPAM_METRICS.releases)).toEqual([[{ outcome: 'failed' }, 1]]);
    const logged = JSON.parse(String(error.mock.calls[0]?.[0])) as Record<string, unknown>;
    expect(logged).toEqual({
      event: 'spam.release.failed',
      holdId: HOLD_ID,
      businessId: TENANT.businessId,
      errorClass: 'Error',
    });
  });

  it('counts the stores a summary run sent and failed, and nothing for an empty run', () => {
    // Arrange
    const { signals, recorded } = recordingSignals();

    // Act
    signals.summaryRan({ sent: 3, failed: 1 });
    signals.summaryRan({ sent: 0, failed: 0 });

    // Assert
    expect(countsOf(recorded, SPAM_METRICS.summaryStores)).toEqual([
      [{ outcome: 'sent' }, 3],
      [{ outcome: 'failed' }, 1],
    ]);
  });

  it('labels every signal with closed sets only', () => {
    // Arrange
    const { signals, recorded } = recordingSignals();

    // Act
    signals.summaryRan({ sent: 1, failed: 1 });
    signals.ruleMatched('to_spam');
    signals.releaseEnded('unavailable');

    // Assert
    expectClosedLabels(recorded);
  });
});
