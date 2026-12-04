import type { SpamRuleBacktestView, SpamRuleDraft } from '@cod/shared';
import { backtest, BACKTEST_WINDOW } from '../domain/rules/backtest';
import { backtestViewOf } from '../domain/rules/hints';
import { requireStore } from '../domain/spam-reach';
import type { SpamCaller } from './held-orders.service';
import type { OrderSamplesPort } from './ports/order-samples.port';

const MS_PER_DAY = 86_400_000;

/**
 * How a draft rule would have judged a store's recent orders (D4606): reading needs `orders.spam.view` on the store,
 * the request's active store when none is named. Another store's or business's orders are never read.
 */
export class SpamRuleBacktestService {
  constructor(private readonly samples: OrderSamplesPort) {}

  /** @throws SpamStoreRefusedError */
  async check(
    caller: SpamCaller,
    storeId: string | undefined,
    draft: SpamRuleDraft,
    now: Date,
  ): Promise<SpamRuleBacktestView> {
    const store = requireStore(caller.reach.view, storeId ?? caller.activeStoreId);
    const since = new Date(now.getTime() - BACKTEST_WINDOW.days * MS_PER_DAY);
    const samples = await this.samples.recent(caller.scope, store, since, BACKTEST_WINDOW.limit);
    return backtestViewOf(backtest(draft, samples));
  }
}
