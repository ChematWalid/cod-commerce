import { SPAM_RULE_HINTS, SPAM_RULE_LIMITS, type SpamRuleBacktestView, type SpamRuleHint } from '@cod/shared';
import type { BacktestCounts } from './backtest';

const PERCENT = 100;

/** Some orders matched, but too few to show their counts without naming a buyer (D4614). */
const isFew = (matched: number): boolean => matched > 0 && matched < SPAM_RULE_LIMITS.quality.minMatchedForShare;
const percentOf = (share: number): number => Math.round(share * PERCENT);

/**
 * The quality hints of a backtest (D4606), thresholds from `limits.json`:
 * - `partial` when a condition could not be replayed;
 * - `few-matched` when 1 to `minMatchedForShare - 1` orders matched: their counts are hidden (D4614), so no hint that
 *   would give them away follows, `thin` aside;
 * - `thin` when `sampleSize < thinOrders`: nothing else is said, the data cannot support it;
 * - `none-matched` when the rule would have caught nothing;
 * - `too-broad` when `matched / sampleSize >= broadShare`;
 * - `mostly-kept` when `decided >= minDecided`, `matched >= minMatchedForShare` and
 *   `kept / decided > 1 - deliveredShare`: over four in five of the decided orders the rule would have held were ones
 *   the merchant kept (no Delivered status exists yet, so Confirmed and Scheduled stand for it).
 */
export function hintsOf({ sampleSize, matched, decided, kept, skippedConditions }: BacktestCounts): SpamRuleHint[] {
  const { thinOrders, minDecided, minMatchedForShare, deliveredShare, broadShare } = SPAM_RULE_LIMITS.quality;
  const hints: SpamRuleHint[] = [];
  if (skippedConditions.length > 0)
    hints.push({ code: SPAM_RULE_HINTS.PARTIAL, params: { skipped: skippedConditions.length } });
  const few = isFew(matched);
  if (few) hints.push({ code: SPAM_RULE_HINTS.FEW_MATCHED, params: { min: minMatchedForShare } });
  if (sampleSize < thinOrders) {
    return [...hints, { code: SPAM_RULE_HINTS.THIN, params: { sampleSize, min: thinOrders } }];
  }
  if (few) return hints;
  if (matched === 0) return [...hints, { code: SPAM_RULE_HINTS.NONE_MATCHED }];
  if (matched / sampleSize >= broadShare) {
    hints.push({ code: SPAM_RULE_HINTS.TOO_BROAD, params: { percent: percentOf(matched / sampleSize) } });
  }
  if (decided >= minDecided && matched >= minMatchedForShare && kept / decided > 1 - deliveredShare) {
    hints.push({ code: SPAM_RULE_HINTS.MOSTLY_KEPT, params: { percent: percentOf(kept / decided), decided } });
  }
  return hints;
}

/** The answer of a backtest: the counts, the kept share of the decided orders and the hints; few counts hidden. */
export function backtestViewOf(counts: BacktestCounts): SpamRuleBacktestView {
  const { sampleSize, matched, decided, kept, skippedConditions } = counts;
  const hidden = isFew(matched);
  return {
    sampleSize,
    matched: hidden ? null : matched,
    decided: hidden ? null : decided,
    keptShare: hidden || decided === 0 ? null : kept / decided,
    skippedConditions,
    hints: hintsOf(counts),
  };
}
