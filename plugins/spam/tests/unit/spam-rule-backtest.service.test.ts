import { SPAM_RULE_LIMITS, type SpamRuleDraft, type TenantScope, toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { SpamCaller } from '../../application/held-orders.service';
import type { OrderSample, OrderSamplesPort } from '../../application/ports/order-samples.port';
import { SpamRuleBacktestService } from '../../application/spam-rule-backtest.service';
import { SpamStoreRefusedError } from '../../domain/errors';

const SCOPE: TenantScope = { businessId: toBusinessId('9101') };
const S1 = toStoreId('9201');
const S2 = toStoreId('9202');
const NOW = new Date('2026-12-01T00:00:00Z');
const DRAFT: SpamRuleDraft = {
  name: 'Big',
  enabled: true,
  action: 'spam',
  conditions: [{ field: 'quantity', op: 'gte', value: 5 }],
};

const order = (status: string): OrderSample => ({
  customerName: 'Amine',
  address: null,
  phoneE164: '+213555000111',
  wilayaCode: '16',
  itemCount: 6,
  deliveryType: 'home',
  attribution: null,
  formMs: null,
  deviceId: null,
  status,
  createdAt: NOW,
});

const caller = (view: readonly (typeof S1)[]): SpamCaller => ({
  scope: SCOPE,
  activeStoreId: S1,
  reach: { businessStores: [S1, S2], view: [...view], manage: [], viewPhone: [] },
});

function samples(byStore: Record<string, OrderSample[]>) {
  const reads: { storeId: string; since: Date; limit: number }[] = [];
  const port: OrderSamplesPort = {
    recent: (_scope, storeId, since, limit) => {
      reads.push({ storeId, since, limit });
      return Promise.resolve(byStore[storeId] ?? []);
    },
  };
  return { port, reads };
}

describe('SpamRuleBacktestService', () => {
  it('reads the named store within the window and cap from the limits, and weighs the draft over it', async () => {
    const { port, reads } = samples({ [S1]: Array.from({ length: 40 }, () => order('Cancelled')) });
    const view = await new SpamRuleBacktestService(port).check(caller([S1]), undefined, DRAFT, NOW);
    expect(view).toMatchObject({ sampleSize: 40, matched: 40, decided: 40, keptShare: 0 });
    expect(reads).toEqual([
      {
        storeId: S1,
        since: new Date(NOW.getTime() - SPAM_RULE_LIMITS.quality.sampleDays * 86_400_000),
        limit: SPAM_RULE_LIMITS.quality.sampleMax,
      },
    ]);
  });

  it('never counts another store: it reads only the store asked for', async () => {
    const { port } = samples({ [S1]: [], [S2]: Array.from({ length: 40 }, () => order('Confirmed')) });
    const view = await new SpamRuleBacktestService(port).check(caller([S1, S2]), S1, DRAFT, NOW);
    expect(view.sampleSize).toBe(0);
  });

  it('refuses a store the caller cannot view, reading nothing', async () => {
    const { port, reads } = samples({ [S2]: [order('Confirmed')] });
    await expect(new SpamRuleBacktestService(port).check(caller([S1]), S2, DRAFT, NOW)).rejects.toBeInstanceOf(
      SpamStoreRefusedError,
    );
    expect(reads).toEqual([]);
  });
});
