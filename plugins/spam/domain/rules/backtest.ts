import { type Attribution, type SpamRuleDraft, trafficSourceOf } from '@cod/shared';
import { compileCondition } from './predicates';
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
  readonly lostAt: Date | null;
}

/**
 * The rule fields no past order can answer: the user agent is not stored on orders and velocity is not kept beyond
 * the live counters, so these facts are unknown (D4610 a) and a backtest leaves their conditions out.
 */
const UNREPLAYABLE_FIELDS: ReadonlySet<string> = new Set(['app', ...VELOCITY_RULE_FIELDS]);

/**
 * Statuses of an order the merchant kept (D4610 e): confirmed or any state after it, so moving forward (shipped,
 * delivered) never stops an order counting as kept.
 */
const KEPT_STATUSES: ReadonlySet<string> = new Set([
  'Confirmed',
  'Scheduled',
  'PartiallyShipped',
  'Shipped',
  'PartiallyDelivered',
  'Delivered',
]);
const NOT_KEPT_STATUSES: ReadonlySet<string> = new Set(['Cancelled', 'Returned']);

const isKept = ({ status, lostAt }: BacktestSample): boolean =>
  KEPT_STATUSES.has(status) || (status === 'Returned' && lostAt !== null);
const isDecided = (sample: BacktestSample): boolean => isKept(sample) || NOT_KEPT_STATUSES.has(sample.status);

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
    // 0 means the form saw no input: 0 seconds, as at the gate (D4611); only a missing timing is unknown.
    fillSeconds: sample.formMs === null ? null : sample.formMs / MS_PER_SECOND,
    app: null,
    velocity: null,
  };
}

/**
 * Replays `draft` over `samples`: the conditions that cannot be replayed are dropped (and listed by index), the others
 * are compiled once and must all hold. A draft with nothing left to replay matches nothing.
 */
export function backtest(draft: SpamRuleDraft, samples: readonly BacktestSample[]): BacktestCounts {
  const skippedConditions = draft.conditions.flatMap(({ field }, index) =>
    UNREPLAYABLE_FIELDS.has(field) ? [index] : [],
  );
  const replayed = draft.conditions.filter((_, index) => !skippedConditions.includes(index)).map(compileCondition);
  const matched =
    replayed.length === 0
      ? []
      : samples.filter((sample) => {
          const subject = subjectOfSample(sample);
          return replayed.every((matches) => matches(subject));
        });
  return {
    sampleSize: samples.length,
    matched: matched.length,
    decided: matched.filter(isDecided).length,
    kept: matched.filter(isKept).length,
    skippedConditions,
  };
}
