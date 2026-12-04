import { SPAM_RULE_LIMITS, type SpamRuleBacktestView, type SpamRuleDraft, touchesBuyerData } from '@cod/shared';
import { backtest } from '../domain/rules/backtest';
import { backtestViewOf } from '../domain/rules/hints';
import { requireStore } from '../domain/spam-reach';
import type { SpamCaller } from './held-orders.service';
import type { OrderSamplesPort } from './ports/order-samples.port';

const MS_PER_DAY = 86_400_000;

/**
 * How a draft rule would have judged a store's recent orders (D4606): it needs `orders.spam.manage` on the store, the
 * request's active store when none is named, and `orders.spam.view-phone` there too when a condition is on buyer data
 * (D4614), since its counts would tell who ordered. Another store's or business's orders are never read.
 */
export class SpamRuleBacktestService {
  constructor(private readonly samples: OrderSamplesPort) {}

  /**
   * Reads the last `sampleDays` days of orders, the newest `sampleMax` of them (`limits.json`).
   * @throws SpamStoreRefusedError
   */
  async check(
    caller: SpamCaller,
    storeId: string | undefined,
    draft: SpamRuleDraft,
    now: Date,
  ): Promise<SpamRuleBacktestView> {
    const store = requireStore(caller.reach.manage, storeId ?? caller.activeStoreId);
    if (touchesBuyerData(draft)) requireStore(caller.reach.viewPhone, store);
    const { sampleDays, sampleMax } = SPAM_RULE_LIMITS.quality;
    const since = new Date(now.getTime() - sampleDays * MS_PER_DAY);
    const samples = await this.samples.recent(caller.scope, store, since, sampleMax);
    return backtestViewOf(backtest(draft, samples));
  }
}
