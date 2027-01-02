import { z } from 'zod';
import type { SpamRuleDraft } from './draft';
import { SPAM_RULE_LIMITS, type SPAM_RULE_SCHEMA } from './files';
import type { SPAM_RULE_TEMPLATES } from './templates';

/**
 * A saved rule of a store (D4600): its draft, its id and its place in the store's evaluation order (0 first).
 * `invalid` marks a stored row that no longer reads as a draft (the schema changed under it): it is listed off and
 * without conditions so the merchant can delete it, and the gate skips it.
 */
export interface SpamRuleView extends SpamRuleDraft {
  readonly id: string;
  readonly position: number;
  readonly invalid?: true;
}

export interface SavedSpamRule extends SpamRuleView {
  readonly updatedAt: string;
}

/** The `updatedAt` the rule of a `PUT /spam/rules/:id` was read at, next to its draft. */
export const expectedRuleVersionSchema = z.object({ expectedUpdatedAt: z.iso.datetime() });

/** `PUT /spam/rules/order`: every rule id of the store, once each, in the new evaluation order. */
export const spamRuleOrderSchema = z.strictObject({ ids: z.array(z.string()).max(SPAM_RULE_LIMITS.maxRules) });

/** The quality hints of a backtest (D4606); the dashboard translates each code, so no prose travels. */
export const SPAM_RULE_HINTS = {
  /** Fewer past orders than `quality.thinOrders`: not enough data to judge. */
  THIN: 'thin',
  /** Some conditions could not be replayed on past orders; the result covers the others. */
  PARTIAL: 'partial',
  NONE_MATCHED: 'none-matched',
  /**
   * Some orders matched, but fewer than `quality.minMatchedForShare` (`params.min`): the counts are hidden, so a check
   * never singles out one buyer's order or its outcome (D4614).
   */
  FEW_MATCHED: 'few-matched',
  /** The rule would have caught `quality.broadShare` or more of the past orders. */
  TOO_BROAD: 'too-broad',
  /** Most of the decided orders the rule would have caught were kept. */
  MOSTLY_KEPT: 'mostly-kept',
} as const;

/** One of {@link SPAM_RULE_HINTS}. */
export type SpamRuleHintCode = (typeof SPAM_RULE_HINTS)[keyof typeof SPAM_RULE_HINTS];

/** A hint and the whole numbers (counts, percents) its text names. */
export interface SpamRuleHint {
  readonly code: SpamRuleHintCode;
  readonly params?: Readonly<Record<string, number>>;
}

/**
 * `POST /spam/rules/backtest` (D4606): how a draft would have judged the store's recent orders. `decided` counts the
 * matched orders that were kept or lost (pending ones are left out); `keptShare` is null when none is decided.
 * `skippedConditions` are the condition indexes that cannot be replayed on past orders (velocity, in-app browser).
 * When 1 to `quality.minMatchedForShare - 1` orders matched, `matched`, `decided` and `keptShare` are null and the
 * hints carry `few-matched` (D4614): a count that small would name a buyer and how their order ended.
 */
export interface SpamRuleBacktestView {
  readonly sampleSize: number;
  readonly matched: number | null;
  readonly decided: number | null;
  readonly keptShare: number | null;
  readonly skippedConditions: readonly number[];
  readonly hints: readonly SpamRuleHint[];
}

/** What `GET /spam/rules/schema` serves (D4601): the builder renders only from it. */
export interface SpamRuleSchemaView {
  readonly schema: typeof SPAM_RULE_SCHEMA;
  readonly limits: typeof SPAM_RULE_LIMITS;
  readonly templates: typeof SPAM_RULE_TEMPLATES;
}
