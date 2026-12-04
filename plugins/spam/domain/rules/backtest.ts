import { type Attribution, SPAM_RULE_LIMITS, type SpamRuleDraft, trafficSourceOf } from '@cod/shared';
import { conditionMatches } from './predicates';
import type { RuleSubject } from './subject';
import { VELOCITY_RULE_FIELDS } from './velocity-windows';

const MS_PER_SECOND = 1000;

/** The part of a past order a backtest replays a rule over (D4606). */
export interface BacktestSample {
  readonly customerName: string;
  readonly address: string | null;
  readonly phoneE164: string;
  readonly wilayaCode: string;
  readonly itemCount: number;
  readonly deliveryType: string;
  readonly attribution: Attribution | null;
  readonly formMs: number | null;
  readonly status: string;
}

/**
 * The rule fields no past order can answer: the user agent is not stored on orders and velocity is not kept beyond
 * the live counters, so these facts are unknown (D4610 a) and a backtest leaves their conditions out.
 */
const UNREPLAYABLE_FIELDS: ReadonlySet<string> = new Set(['app', ...VELOCITY_RULE_FIELDS]);

/** Statuses of an order the merchant kept (D4610 e). */
const KEPT_STATUSES: ReadonlySet<string> = new Set(['Confirmed', 'Scheduled']);
/** Statuses of an order that was lost; any other status (Pending) is not decided yet. */
const LOST_STATUSES: ReadonlySet<string> = new Set(['Cancelled', 'Returned']);

/** What a backtest counted; `kept` and `decided` are over the matched orders only. */
export interface BacktestCounts {
  readonly sampleSize: number;
  readonly matched: number;
  readonly decided: number;
  readonly kept: number;
  readonly skippedConditions: readonly number[];
}

/** The {@link RuleSubject} of a past order: the facts it stored, the others unknown. */
export function subjectOfSample(sample: BacktestSample): RuleSubject {
  return {
    name: sample.customerName,
    address: sample.address,
    phoneE164: sample.phoneE164,
    wilayaCode: Number(sample.wilayaCode),
    quantity: sample.itemCount,
    delivery: sample.deliveryType === 'stopdesk' ? 'desk' : 'home',
    source: trafficSourceOf(sample.attribution ?? undefined),
    fillSeconds: sample.formMs !== null && sample.formMs > 0 ? sample.formMs / MS_PER_SECOND : null,
    app: null,
    velocity: null,
  };
}

/**
 * Replays `draft` over `samples`: the conditions that cannot be replayed are dropped (and listed by index), the others
 * must all hold. A draft with nothing left to replay matches nothing.
 */
export function backtest(draft: SpamRuleDraft, samples: readonly BacktestSample[]): BacktestCounts {
  const skippedConditions = draft.conditions.flatMap(({ field }, index) =>
    UNREPLAYABLE_FIELDS.has(field) ? [index] : [],
  );
  const replayed = draft.conditions.filter((_, index) => !skippedConditions.includes(index));
  const matched =
    replayed.length === 0
      ? []
      : samples.filter((sample) => {
          const subject = subjectOfSample(sample);
          return replayed.every((condition) => conditionMatches(condition, subject));
        });
  return {
    sampleSize: samples.length,
    matched: matched.length,
    decided: matched.filter(({ status }) => KEPT_STATUSES.has(status) || LOST_STATUSES.has(status)).length,
    kept: matched.filter(({ status }) => KEPT_STATUSES.has(status)).length,
    skippedConditions,
  };
}

/** The sample window a backtest reads, from `limits.json`: the last `sampleDays` days, newest `sampleMax` orders. */
export const BACKTEST_WINDOW = {
  limit: SPAM_RULE_LIMITS.quality.sampleMax,
  days: SPAM_RULE_LIMITS.quality.sampleDays,
} as const;
