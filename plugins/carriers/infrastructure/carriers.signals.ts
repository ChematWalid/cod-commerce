import { CarrierUnavailableError, type DispatchReason } from '@cod/shared';
import { type Counter, type Histogram, type Meter, metrics, SpanStatusCode, trace } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import {
  CALL_DURATION_BUCKETS_S,
  CARRIERS_METER_NAME,
  CARRIERS_METRICS as M,
  CARRIERS_SPANS,
  DISPATCH_DURATION_BUCKETS_S,
  MS_PER_SECOND,
} from '../domain/constants';
import type { CarrierAccountSignals } from '../domain/ports/carrier-activity.port';
import type { CarrierCallOutcome, CarrierCallSignals } from '../domain/ports/carrier-call.port';
import type { DispatchSignal, DispatchSignals } from '../domain/ports/dispatch-job.port';
import type { ParcelActionSignals } from '../domain/ports/parcel-action.port';
import type { DoubtEnd, TakeoverSignals } from '../domain/ports/takeover.port';

const LOG_CONTEXT = 'Carriers';

const line = (event: string, fields: object): string => JSON.stringify({ event: `carriers.${event}`, ...fields });

interface Instruments {
  readonly locationShort: Counter;
  readonly attempts: Counter;
  readonly preflightFailures: Counter;
  readonly accountsChanged: Counter;
  readonly parcelActions: Counter;
  readonly takeovers: Counter;
  readonly dispatchDuration: Histogram;
  readonly callDuration: Histogram;
}

function instrumentsOn(meter: Meter): Instruments {
  const counter = (name: string, description: string): Counter => meter.createCounter(name, { description });
  const seconds = (name: string, description: string, buckets: number[]): Histogram =>
    meter.createHistogram(name, { description, unit: 's', advice: { explicitBucketBoundaries: buckets } });
  return {
    attempts: counter(M.attempts, 'Parcels settled, by carrier system, result and reason'),
    preflightFailures: counter(M.preflightFailures, 'Orders refused before any parcel, by reason'),
    accountsChanged: counter(M.accountsChanged, 'Carrier accounts changed, by action and system'),
    parcelActions: counter(M.parcelActions, 'Parcel requests ended, by kind, outcome and reason'),
    takeovers: counter(M.takeovers, 'Unconfirmed parcels settled or found, by carrier system and result'),
    locationShort: counter(M.locationShort, 'Dispatches refused because the location lacked the units'),
    dispatchDuration: seconds(M.dispatchDuration, 'Dispatch asked to parcel settled', DISPATCH_DURATION_BUCKETS_S),
    callDuration: seconds(M.callDuration, 'One carrier call, by system and result', CALL_DURATION_BUCKETS_S),
  };
}

function countShortLocation({ locationShort }: Instruments, reason: DispatchReason): void {
  if (reason === 'locationShort') locationShort.add(1);
}

/** Runs `work` in an active span named `name`, marked failed when it throws. */
const traced = <T>(name: string, work: () => Promise<T>): Promise<T> =>
  trace.getTracer(CARRIERS_METER_NAME).startActiveSpan(name, async (span) => {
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
 * Carriers' signals (ADR 0015): JSON log lines holding ids, codes and class names only, and OTel counters, histograms
 * and spans whose labels are catalogue keys and closed codes. A failing meter never reaches the caller.
 */
export class OtelCarrierSignals
  implements DispatchSignals, CarrierCallSignals, CarrierAccountSignals, ParcelActionSignals, TakeoverSignals
{
  private instruments: Instruments | undefined;

  constructor(
    private readonly meterOf: () => Meter = () => metrics.getMeter(CARRIERS_METER_NAME),
    private readonly now: () => number = Date.now,
  ) {}

  preflightRefused(refusal: Parameters<DispatchSignals['preflightRefused']>[0]): void {
    this.record((on) => {
      on.preflightFailures.add(1, { reason: refusal.reason });
      countShortLocation(on, refusal.reason);
    });
    Logger.verbose(line('dispatch.refused', refusal), LOG_CONTEXT);
  }

  started(parcel: DispatchSignal): void {
    Logger.verbose(line('dispatch.started', parcel), LOG_CONTEXT);
  }

  succeeded(parcel: Parameters<DispatchSignals['succeeded']>[0]): void {
    this.settled(parcel, 'succeeded', parcel.heldIn === null ? 'none' : 'orderNotShipped');
    if (parcel.heldIn === null) Logger.info(line('dispatch.succeeded', parcel), LOG_CONTEXT);
    else Logger.warn(line('dispatch.order_not_shipped', parcel), LOG_CONTEXT);
  }

  failed(parcel: Parameters<DispatchSignals['failed']>[0]): void {
    this.settled(parcel, 'failed', parcel.reason);
    this.record((on) => {
      countShortLocation(on, parcel.reason);
    });
    Logger.warn(line('dispatch.failed', parcel), LOG_CONTEXT);
  }

  putOff(parcel: Parameters<DispatchSignals['putOff']>[0]): void {
    Logger.info(line('dispatch.put_off', parcel), LOG_CONTEXT);
  }

  answerUnsaved(parcel: Parameters<DispatchSignals['answerUnsaved']>[0]): void {
    Logger.error(line('dispatch.answer_unsaved', parcel), LOG_CONTEXT);
  }

  giveUpFailed(parcel: Parameters<DispatchSignals['giveUpFailed']>[0]): void {
    Logger.error(line('dispatch.give_up_failed', parcel), LOG_CONTEXT);
  }

  notQueued(lost: Parameters<DispatchSignals['notQueued']>[0]): void {
    Logger.error(line('dispatch.not_queued', lost), LOG_CONTEXT);
  }

  /** Starts the alerted series at 0: `increase()` misses the first event of a series born with it. */
  start(systems: readonly string[]): void {
    this.record((on) => {
      on.takeovers.add(0, { carrier_system: 'unknown', result: 'faulted' });
      for (const system of systems) on.takeovers.add(0, { carrier_system: system, result: 'not_adopted' });
    });
  }

  takenOver(parcel: Parameters<TakeoverSignals['takenOver']>[0]): void {
    this.record((on) => {
      on.takeovers.add(1, { carrier_system: parcel.system, result: parcel.outdated ? 'taken_outdated' : 'taken' });
    });
    const taken = line('takeover.taken', parcel);
    if (parcel.outdated || parcel.heldIn !== null) Logger.warn(taken, LOG_CONTEXT);
    else Logger.info(taken, LOG_CONTEXT);
  }

  doubtEnded(parcel: DoubtEnd): void {
    this.record((on) => {
      on.takeovers.add(1, { carrier_system: parcel.system, result: parcel.result });
    });
    const ended = line('doubt.ended', parcel);
    if (parcel.result === 'not_adopted') Logger.warn(ended, LOG_CONTEXT);
    else Logger.info(ended, LOG_CONTEXT);
  }

  takeoverFaulted(fault: Parameters<TakeoverSignals['takeoverFaulted']>[0]): void {
    this.record((on) => {
      on.takeovers.add(1, { carrier_system: 'unknown', result: 'faulted' });
    });
    Logger.error(line('takeover.faulted', fault), LOG_CONTEXT);
  }

  actionEnded(action: Parameters<ParcelActionSignals['actionEnded']>[0]): void {
    this.record((on) => {
      on.parcelActions.add(1, { kind: action.kind, outcome: action.status, reason: action.code ?? 'none' });
    });
    const ended = line('parcel_action.ended', action);
    if (action.status === 'failed') Logger.warn(ended, LOG_CONTEXT);
    else Logger.info(ended, LOG_CONTEXT);
  }

  actionsPutOff({ groupId, businessId, kind, why }: Parameters<ParcelActionSignals['actionsPutOff']>[0]): void {
    Logger.info(line('parcel_action.put_off', { groupId, businessId, kind, why }), LOG_CONTEXT);
  }

  actionsNotQueued(lost: Parameters<ParcelActionSignals['actionsNotQueued']>[0]): void {
    Logger.error(line('parcel_action.not_queued', lost), LOG_CONTEXT);
  }

  accountChanged({ action, system }: Parameters<CarrierAccountSignals['accountChanged']>[0]): void {
    this.record((on) => {
      on.accountsChanged.add(1, { action, carrier_system: system });
    });
  }

  callFaulted(fault: Parameters<CarrierCallSignals['callFaulted']>[0]): void {
    Logger.error(line('call.faulted', fault), LOG_CONTEXT);
  }

  breakerOpen(call: Parameters<CarrierCallSignals['breakerOpen']>[0]): void {
    Logger.warn(line('breaker.open', call), LOG_CONTEXT);
  }

  authFailed(call: Parameters<CarrierCallSignals['authFailed']>[0]): void {
    Logger.warn(line('account.auth_failed', call), LOG_CONTEXT);
  }

  batch<T>(work: () => Promise<T>): Promise<T> {
    return traced(CARRIERS_SPANS.batch, work);
  }

  parcel<T>(work: () => Promise<T>): Promise<T> {
    return traced(CARRIERS_SPANS.parcel, work);
  }

  ownOrder<T>(work: () => Promise<T>): Promise<T> {
    return traced(CARRIERS_SPANS.ownOrder, work);
  }

  calling<T extends CarrierCallOutcome>(system: string, work: () => Promise<T>): Promise<T> {
    return traced(CARRIERS_SPANS.call, async () => {
      const started = this.now();
      // What a throw means: the request certainly did not leave, or it may have.
      let result = 'no_answer';
      try {
        const answer = await work();
        result = answer.ok ? 'ok' : answer.failure.kind;
        return answer;
      } catch (error: unknown) {
        if (error instanceof CarrierUnavailableError) result = 'unavailable';
        throw error;
      } finally {
        const seconds = (this.now() - started) / MS_PER_SECOND;
        this.record((on) => {
          on.callDuration.record(seconds, { carrier_system: system, result });
        });
      }
    });
  }

  private settled({ system, askedAt }: DispatchSignal, result: 'succeeded' | 'failed', reason: string): void {
    this.record((on) => {
      on.attempts.add(1, { carrier_system: system, result, reason });
      on.dispatchDuration.record((this.now() - askedAt.getTime()) / MS_PER_SECOND, { carrier_system: system });
    });
  }

  /** A failing meter is logged, its error class only, and never reaches the caller. */
  private record(write: (on: Instruments) => void): void {
    try {
      this.instruments ??= instrumentsOn(this.meterOf());
      write(this.instruments);
    } catch (error: unknown) {
      const errorClass = error instanceof Error ? error.name : typeof error;
      Logger.warn(line('signals.failed', { errorClass }), LOG_CONTEXT);
    }
  }
}

/** The one instance the plugin's use cases report to. */
export const carrierSignals = new OtelCarrierSignals();
