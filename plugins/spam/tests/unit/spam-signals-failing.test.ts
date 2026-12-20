import type { HoldReview, OperationContext } from '@cod/plugin-order-intake';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import {
  type SpamGateVerdict,
  type SpamRuleAction,
  type SpamRuleDraft,
  type SpamRuleView,
  toStoreId,
} from '@cod/shared';
import { Logger, type RequestContext } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SpamCaller } from '../../application/held-orders.service';
import type { SpamRuleStore } from '../../application/ports/spam-rules.port';
import type { SpamEvaluator } from '../../application/spam-evaluator';
import { SpamRuleBacktestService } from '../../application/spam-rule-backtest.service';
import { GateSpamRules } from '../../infrastructure/gate-spam-rules';
import { OrderIntakeHeldOrders } from '../../infrastructure/order-intake-held-orders.adapter';
import { SpamGateAdapter } from '../../infrastructure/spam-gate.adapter';
import { aDraft, evaluatorIn, inputOf, TENANT } from '../fakes/evaluator-world';
import { failingSignals } from '../fakes/recording-signals';

const STORE = toStoreId('9201');
const PHONE = '+213555123456';
const HOLD_ID = '7300000000000000123';
const ctx = {} as RequestContext;

let nextId = 7_300_000_000_000_000_000n;
const rule = (action: SpamRuleAction): SpamRuleView => {
  nextId += 1n;
  const conditions = [{ field: 'wilaya', op: 'in_list', value: [16] }] as SpamRuleView['conditions'];
  return { id: String(nextId), name: action, enabled: true, action, conditions, position: 0 };
};

/** Every `spam.signals.failed` warning, parsed. */
const signalWarnings = (warn: { mock: { calls: unknown[][] } }): Record<string, unknown>[] =>
  warn.mock.calls
    .map(([line]) => JSON.parse(String(line)) as Record<string, unknown>)
    .filter(({ event }) => event === 'spam.signals.failed');

describe('a failing meter (issue 507)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('leaves the gate verdict unchanged and logs the failure by error class only', async () => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const verdict: SpamGateVerdict = { verdict: 'hold', reasons: [{ code: 'JUNK_PHONE' }], device: null };
    const evaluator = { evaluate: () => Promise.resolve(verdict) } as unknown as SpamEvaluator;
    const gate = new SpamGateAdapter(evaluator, failingSignals());

    // Act
    const answer = await gate.evaluate(ctx as unknown as OperationContext, inputOf(aDraft('Amina Buyer', PHONE)));

    // Assert
    expect(answer).toBe(verdict);
    const warnings = signalWarnings(warn);
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings[0]).toEqual({ event: 'spam.signals.failed', errorClass: 'RangeError' });
    expect(JSON.stringify(warn.mock.calls)).not.toContain(PHONE);
  });

  it('leaves the rules read unchanged: a skipped row still leaves the usable rules', async () => {
    // Arrange
    vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const usableRule = rule('flag');
    const stale = {
      stamp: () => Promise.resolve('s1'),
      list: () => Promise.resolve([{ ...rule('spam'), invalid: true }, usableRule]),
    } as unknown as SpamRuleStore;

    // Act
    const rules = await new GateSpamRules(stale, failingSignals()).rulesOf(TENANT, STORE);

    // Assert
    expect(rules).toEqual([usableRule]);
  });

  it('leaves the evaluator outcome unchanged when counting a rule match fails', async () => {
    // Arrange
    vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const rules = [rule('flag'), rule('spam')];
    const { evaluator: counted } = evaluatorIn({ rules });
    const { evaluator: failing } = evaluatorIn({ rules, signals: failingSignals() });

    // Act
    const expected = await counted.evaluate(TENANT, inputOf(aDraft()));
    const answer = await failing.evaluate(TENANT, inputOf(aDraft()));

    // Assert
    expect(answer).toEqual(expected);
  });

  it('leaves a release and a backtest unchanged', async () => {
    // Arrange
    vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const review = { release: () => Promise.resolve({ kind: 'already_handled' }) } as unknown as HoldReview;
    const backtests = new SpamRuleBacktestService({ recent: () => Promise.resolve([]) }, failingSignals());
    const caller: SpamCaller = {
      scope: TENANT,
      activeStoreId: STORE,
      reach: { businessStores: [STORE], view: [STORE], manage: [STORE], viewPhone: [] },
    };
    const draft: SpamRuleDraft = { name: 'Big', enabled: true, action: 'spam', conditions: [] };
    const scope = new RequestTenantScope(ctx, TENANT.businessId);

    // Act
    const released = await new OrderIntakeHeldOrders(review, failingSignals()).release(scope, [STORE], HOLD_ID);
    const checked = await backtests.check(caller, undefined, draft, new Date());

    // Assert
    expect(released).toEqual({ kind: 'already_handled' });
    expect(checked.sampleSize).toBe(0);
  });
});
