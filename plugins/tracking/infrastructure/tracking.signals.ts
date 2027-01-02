import { type ParcelEventOutcome, TRACKING_ERROR_CODES as C, type TrackingStatus } from '@cod/shared';
import { type Counter, type Histogram, type Meter, metrics, SpanStatusCode, trace } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import {
  APPLY_DURATION_BUCKETS_S,
  RENDER_DURATION_BUCKETS_S,
  TRACKING_METER_NAME,
  TRACKING_METRICS as M,
  TRACKING_SPANS,
} from '../domain/constants';
import { TrackingRefusalError } from '../domain/errors';
import type { LabelExpirySignals } from '../domain/ports/label-expiry.port';
import type { TrackingActionSignals } from '../domain/ports/parcel-actions.port';
import type {
  AppliedEventRef,
  EndCorrectionSignals,
  LabelSignals,
  LossSignals,
  ParcelEndSignals,
  ParcelEventSignals,
  ReopenSignals,
  UndispatchSignals,
} from '../domain/ports/signals.port';

const LOG_CONTEXT = 'Tracking';
const line = (event: string, fields: object): string => JSON.stringify({ event, ...fields });
const classOf = (error: unknown): string => (error instanceof Error ? error.name : typeof error);

interface Instruments {
  readonly events: Counter;
  readonly labels: Counter;
  readonly flaggedLate: Counter;
  readonly endsFromHistory: Counter;
  readonly endsCorrected: Counter;
  readonly lost: Counter;
  readonly ordersNotReopened: Counter;
  readonly parcelActions: Counter;
  readonly applyDuration: Histogram;
  readonly renderDuration: Histogram;
}

function instrumentsOn(meter: Meter): Instruments {
  const counter = (name: string, description: string): Counter => meter.createCounter(name, { description });
  const seconds = (name: string, description: string, buckets: number[]): Histogram =>
    meter.createHistogram(name, { description, unit: 's', advice: { explicitBucketBoundaries: buckets } });
  return {
    events: counter(M.events, 'Parcel events applied, by source and outcome'),
    labels: counter(M.labels, 'Label requests, the runs of their jobs and their files deleted, by outcome'),
    flaggedLate: counter(M.flaggedLate, 'Parcels marked late, by stage'),
    endsFromHistory: counter(M.endsFromHistory, 'Ends of parcels looked up in their history, by outcome'),
    endsCorrected: counter(M.endsCorrected, 'Recorded ends of parcels that were wrong, by end, correction and source'),
    lost: counter(M.lost, 'Parcels a member said are lost'),
    ordersNotReopened: counter(
      M.ordersNotReopened,
      'Orders that stayed ended after the end of their parcel was corrected',
    ),
    // The same description as carriers' own: both feed one series.
    parcelActions: counter(M.parcelActions, 'Parcel requests ended, by kind, outcome and reason'),
    applyDuration: seconds(M.applyDuration, 'One parcel event applied', APPLY_DURATION_BUCKETS_S),
    renderDuration: seconds(M.labelRenderDuration, 'One label PDF drawn', RENDER_DURATION_BUCKETS_S),
  };
}

/** Runs `work` in an active span named `name`, marked failed when it throws. */
const traced = <T>(name: string, work: () => Promise<T>): Promise<T> =>
  trace.getTracer(TRACKING_METER_NAME).startActiveSpan(name, async (span) => {
    try {
      return await work();
    } catch (error: unknown) {
      span.setStatus({ code: SpanStatusCode.ERROR });
      throw error;
    } finally {
      span.end();
    }
  });

/**
 * Tracking's signals (ADR 0015): JSON log lines holding ids, codes and class names only, and OTel counters,
 * histograms and spans. A failing meter never reaches the caller.
 */
export class OtelTrackingSignals
  implements
    ParcelEventSignals,
    ParcelEndSignals,
    EndCorrectionSignals,
    LossSignals,
    ReopenSignals,
    UndispatchSignals,
    LabelSignals,
    LabelExpirySignals,
    TrackingActionSignals
{
  private instruments: Instruments | undefined;

  constructor(
    private readonly meterOf: () => Meter = () => metrics.getMeter(TRACKING_METER_NAME),
    private readonly now: () => number = Date.now,
  ) {}

  /** Starts the alerted series at 0: `increase()` misses the first event of a series born with it. */
  start(): void {
    this.record((on) => {
      on.labels.add(0, { outcome: 'failed' });
      on.ordersNotReopened.add(0);
    });
  }

  applying(event: AppliedEventRef, work: () => Promise<ParcelEventOutcome>): Promise<ParcelEventOutcome> {
    const { source } = event;
    return traced(TRACKING_SPANS.applyEvent, async () => {
      const started = this.now();
      try {
        const outcome = await work();
        this.record((on) => {
          on.events.add(1, { source, outcome });
        });
        if (outcome === 'after-terminal') Logger.info(line('parcel.event.after_terminal', event), LOG_CONTEXT);
        return outcome;
      } catch (error: unknown) {
        this.record((on) => {
          on.events.add(1, { source, outcome: 'failed' });
        });
        Logger.error(line('parcel.event.failed', { ...event, errorClass: classOf(error) }), LOG_CONTEXT);
        throw error;
      } finally {
        this.record((on) => {
          on.applyDuration.record((this.now() - started) / 1000);
        });
      }
    });
  }

  undispatching(
    ref: { businessId: string; parcelId: string },
    work: Parameters<UndispatchSignals['undispatching']>[1],
  ): ReturnType<UndispatchSignals['undispatching']> {
    return traced(TRACKING_SPANS.undispatch, async () => {
      try {
        const end = await work();
        // The parcel was delivered or returned while the carrier was asked: that wins (D5215).
        if (end.code === C.PARCEL_FINISHED) Logger.warn(line('parcel.undispatch.conflict', ref), LOG_CONTEXT);
        return end;
      } catch (error: unknown) {
        Logger.error(line('parcel.undispatch.failed', { ...ref, errorClass: classOf(error) }), LOG_CONTEXT);
        throw error;
      }
    });
  }

  labelling<T>(work: () => Promise<T>): Promise<T> {
    return this.printing(async () => {
      try {
        const done = await work();
        this.countLabels('queued');
        return done;
      } catch (error: unknown) {
        this.countUnlabelled(error);
        throw error;
      }
    });
  }

  printing<T>(work: () => Promise<T>): Promise<T> {
    return traced(TRACKING_SPANS.labels, work);
  }

  labelsPrinted(): void {
    this.countLabels('printed');
  }

  labelsNotPrinted(error: unknown): void {
    const refusal = this.countUnlabelled(error);
    if (refusal !== null) Logger.warn(line('parcel.labels.refused', { code: refusal.code }), LOG_CONTEXT);
  }

  labelJobGivenUp(ref: { readonly businessId: string; readonly jobId: string }): void {
    this.countLabels('failed');
    Logger.error(line('parcel.labels.given_up', ref), LOG_CONTEXT);
  }

  labelsExpired(count: number): void {
    if (count > 0)
      this.record((on) => {
        on.labels.add(count, { outcome: 'expired' });
      });
  }

  labelExpiryFailed(ref: Parameters<LabelExpirySignals['labelExpiryFailed']>[0], error: unknown): void {
    this.record((on) => {
      on.labels.add(1, { outcome: 'expiry-failed' });
    });
    Logger.error(line('parcel.labels.expiry_failed', { ...ref, errorClass: classOf(error) }), LOG_CONTEXT);
  }

  async rendering<T>(work: () => Promise<T>): Promise<T> {
    const started = this.now();
    const drawn = await work();
    this.record((on) => {
      on.renderDuration.record((this.now() - started) / 1000);
    });
    return drawn;
  }

  flagged(stage: TrackingStatus, count: number): void {
    if (count > 0)
      this.record((on) => {
        on.flaggedLate.add(count, { stage });
      });
  }

  endFromHistory(...[parcel, outcome]: Parameters<ParcelEndSignals['endFromHistory']>): void {
    this.record((on) => {
      on.endsFromHistory.add(1, { outcome });
    });
    if (outcome === 'unknown') Logger.warn(line('parcel.end.unknown', parcel), LOG_CONTEXT);
  }

  endNotRecorded(parcel: Parameters<ParcelEndSignals['endFromHistory']>[0], error: unknown): void {
    Logger.error(line('parcel.end.not_recorded', { ...parcel, errorClass: classOf(error) }), LOG_CONTEXT);
  }

  endCorrected(corrected: Parameters<EndCorrectionSignals['endCorrected']>[0]): void {
    const { from, to, source } = corrected;
    this.record((on) => {
      on.endsCorrected.add(1, { from, to, source });
    });
    Logger.info(line('parcel.end.corrected', corrected), LOG_CONTEXT);
  }

  markedLost(): void {
    this.record((on) => {
      on.lost.add(1);
    });
  }

  orderNotReopened(order: Parameters<ReopenSignals['orderNotReopened']>[0]): void {
    this.record((on) => {
      on.ordersNotReopened.add(1);
    });
    Logger.warn(line('tracking.order-not-reopened', order), LOG_CONTEXT);
  }

  settledInline(action: Parameters<TrackingActionSignals['settledInline']>[0]): void {
    const { kind, status: outcome, code: reason = 'none' } = action;
    this.record((on) => {
      on.parcelActions.add(1, { kind, outcome, reason });
    });
    const settled = line('tracking.parcel_action.settled', action);
    if (action.status === 'failed') Logger.warn(settled, LOG_CONTEXT);
    else Logger.info(settled, LOG_CONTEXT);
  }

  eventsRejected(rejected: Parameters<TrackingActionSignals['eventsRejected']>[0]): void {
    Logger.warn(line('tracking.parcel_event.undated', rejected), LOG_CONTEXT);
  }

  private countLabels(outcome: 'queued' | 'printed' | 'refused' | 'failed'): void {
    this.record((on) => {
      on.labels.add(1, { outcome });
    });
  }

  private countUnlabelled(error: unknown): TrackingRefusalError | null {
    const refusal = error instanceof TrackingRefusalError && error.code !== C.LABELS_FAILED ? error : null;
    this.countLabels(refusal === null ? 'failed' : 'refused');
    if (refusal === null) Logger.error(line('parcel.labels.failed', { errorClass: classOf(error) }), LOG_CONTEXT);
    return refusal;
  }

  private record(write: (on: Instruments) => void): void {
    try {
      this.instruments ??= instrumentsOn(this.meterOf());
      write(this.instruments);
    } catch (error: unknown) {
      Logger.warn(line('tracking.signals.failed', { errorClass: classOf(error) }), LOG_CONTEXT);
    }
  }
}

/** The one instance the plugin's use cases report to. */
export const trackingSignals = new OtelTrackingSignals();
