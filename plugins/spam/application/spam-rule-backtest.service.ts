import { SPAM_RULE_LIMITS, type SpamRuleBacktestView, type SpamRuleDraft, touchesBuyerData } from '@cod/shared';
import { backtest } from '../domain/rules/backtest';
import { backtestViewOf } from '../domain/rules/hints';
import { SpamStoreRefusedError } from '../domain/errors';
import { requireStore } from '../domain/spam-reach';
import type { SpamCaller } from './held-orders.service';
import type { OrderSamplesPort } from './ports/order-samples.port';
import type { SpamSignals } from './ports/spam-signals.port';

const MS_PER_DAY = 86_400_000;
const MS_PER_SECOND = 1000;

const secondsSince = (started: number): number => (performance.now() - started) / MS_PER_SECOND;

/**
 * How a draft rule would have judged a store's recent orders (D4606): it needs `orders.spam.manage` on the store, the
 * request's active store when none is named, and `orders.spam.view-phone` there too when a condition is on buyer data
 * (D4614), since its counts would tell who ordered. Another store's or business's orders are never read.
 */
export class SpamRuleBacktestService {
  constructor(
    private readonly samples: OrderSamplesPort,
    private readonly signals: Pick<SpamSignals, 'backtestEnded'>,
  ) {}

  /**
   * Reads the last `sampleDays` days of orders, the newest `sampleMax` of them (`limits.json`), and counts how the
   * backtest ended and how long it took.
   * @throws SpamStoreRefusedError
   */
  async check(
    caller: SpamCaller,
    storeId: string | undefined,
    draft: SpamRuleDraft,
    now: Date,
  ): Promise<SpamRuleBacktestView> {
    const started = performance.now();
    try {
      const view = await this.judge(caller, storeId, draft, now);
      this.signals.backtestEnded('ok', secondsSince(started));
      return view;
    } catch (error: unknown) {
      this.signals.backtestEnded(error instanceof SpamStoreRefusedError ? 'refused' : 'failed', secondsSince(started));
      throw error;
    }
  }

  private async judge(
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
