import type { HoldReleaseResult, SpamGateVerdict } from '@cod/shared';
import { type Counter, type Histogram, type Meter, metrics } from '@opentelemetry/api';
import type { BacktestOutcome, RuleMatchAction, SpamSignals } from '../application/ports/spam-signals.port';
import type { DailySummaryOutcome } from '../application/daily-summary.service';
import {
  BACKTEST_DURATION_BUCKETS_S,
  GATE_DURATION_BUCKETS_S,
  SPAM_METER_NAME,
  SPAM_METRICS,
} from '../domain/constants';

const MS_PER_SECOND = 1000;

/** Seconds since `started`, a `performance.now()` reading. */
export const secondsSince = (started: number): number => (performance.now() - started) / MS_PER_SECOND;

/** How a gate evaluation ended: its verdict, or `error` when it threw. */
export type GateOutcome = SpamGateVerdict['verdict'] | 'error';

/** How a "Not spam" ended: the review's answer, or `failed` when it threw. */
export type ReleaseOutcome = HoldReleaseResult['kind'] | 'failed';

interface Instruments {
  readonly gateDecisions: Counter;
  readonly holdReasons: Counter;
  readonly gateDuration: Histogram;
  readonly ruleMatches: Counter;
  readonly rulesInvalidRows: Counter;
  readonly rulesUnavailable: Counter;
  readonly velocityUnavailable: Counter;
  readonly backtests: Counter;
  readonly backtestDuration: Histogram;
  readonly releases: Counter;
  readonly summaryStores: Counter;
}

function instrumentsOn(meter: Meter): Instruments {
  const counter = (name: string, description: string): Counter => meter.createCounter(name, { description });
  const seconds = (name: string, description: string, buckets: number[]): Histogram =>
    meter.createHistogram(name, { description, unit: 's', advice: { explicitBucketBoundaries: buckets } });
  return {
    gateDecisions: counter(SPAM_METRICS.gateDecisions, 'Spam gate verdicts on storefront submits, by verdict'),
    holdReasons: counter(SPAM_METRICS.holdReasons, 'Reasons of held submits, one per reason'),
    gateDuration: seconds(SPAM_METRICS.gateDuration, 'Time to weigh one submit', GATE_DURATION_BUCKETS_S),
    ruleMatches: counter(SPAM_METRICS.ruleMatches, 'Merchant spam rules that matched a submit, by action'),
    rulesInvalidRows: counter(SPAM_METRICS.rulesInvalidRows, 'Stored rules skipped because they no longer read'),
    rulesUnavailable: counter(SPAM_METRICS.rulesUnavailable, 'Submits weighed without rules: the read failed'),
    velocityUnavailable: counter(SPAM_METRICS.velocityUnavailable, 'Submits weighed without velocity: Valkey failed'),
    backtests: counter(SPAM_METRICS.backtests, 'Rule backtests, by outcome'),
    backtestDuration: seconds(SPAM_METRICS.backtestDuration, 'Time of one backtest', BACKTEST_DURATION_BUCKETS_S),
    releases: counter(SPAM_METRICS.releases, '"Not spam" releases, by outcome'),
    summaryStores: counter(SPAM_METRICS.summaryStores, 'Daily summaries per store, sent or failed'),
  };
}

/**
 * The spam signals as OTel counters and histograms on the platform meter (D3418): no-ops until an SDK is registered
 * (ADR 0015), taken on first use so a provider registered after boot still counts. Every label is a closed set.
 */
export class OtelSpamSignals implements SpamSignals {
  private instruments: Instruments | undefined;

  constructor(private readonly meterOf: () => Meter = () => metrics.getMeter(SPAM_METER_NAME)) {}

  ruleMatched(action: RuleMatchAction): void {
    this.on().ruleMatches.add(1, { action });
  }

  backtestEnded(outcome: BacktestOutcome, seconds: number): void {
    this.on().backtests.add(1, { outcome });
    this.on().backtestDuration.record(seconds, { outcome });
  }

  /** One gate evaluation: its outcome and time, and each reason of a hold. */
  gateEnded(verdict: SpamGateVerdict | null, seconds: number): void {
    const outcome: GateOutcome = verdict?.verdict ?? 'error';
    this.on().gateDecisions.add(1, { verdict: outcome });
    this.on().gateDuration.record(seconds, { verdict: outcome });
    if (verdict?.verdict !== 'hold') return;
    for (const { code } of verdict.reasons) this.on().holdReasons.add(1, { reason: code });
  }

  rulesInvalid(rows: number): void {
    if (rows > 0) this.on().rulesInvalidRows.add(rows);
  }

  rulesUnavailable(): void {
    this.on().rulesUnavailable.add(1);
  }

  velocityUnavailable(): void {
    this.on().velocityUnavailable.add(1);
  }

  releaseEnded(outcome: ReleaseOutcome): void {
    this.on().releases.add(1, { outcome });
  }

  summaryRan({ sent, failed }: DailySummaryOutcome): void {
    if (sent > 0) this.on().summaryStores.add(sent, { outcome: 'sent' });
    if (failed > 0) this.on().summaryStores.add(failed, { outcome: 'failed' });
  }

  private on(): Instruments {
    this.instruments ??= instrumentsOn(this.meterOf());
    return this.instruments;
  }
}

/** The one instance the plugin injects as {@link OtelSpamSignals}. */
export const spamSignals = new OtelSpamSignals();
