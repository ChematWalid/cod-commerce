import { ORDER_DB_CONFLICT_EVENT, type OrderDbConflictLabels } from '@cod/shared';
import { type Meter, metrics, SpanStatusCode, trace } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import type {
  CallEnded,
  EditEnded,
  MoveSignal,
  OrderFlowSignals,
  OrderMoveSignals,
  PlacementSource,
  PreConfirmSignalResult,
  RepriceDrift,
} from '../../domain/ports/order-signals.port';
import {
  EDIT_KIND_NONE,
  ORDER_OPS_METER_NAME,
  ORDER_OPS_TRACER_NAME,
  NO_PRICE_TODAY,
  OUTCOME_ERROR,
  OUTCOME_OK,
  OUTCOME_REPLAY,
  OUTCOME_STALE,
} from '../../domain/signals/constants';
import { type Instruments, instrumentsOn } from './instruments';

const LOG_CONTEXT = 'OrderOpsSignals';

function comparisonOf(drift: RepriceDrift): string {
  if (drift === NO_PRICE_TODAY) return NO_PRICE_TODAY;
  return drift === 0 ? 'same' : 'changed';
}

/** The warn or error line of a call that did not do what was asked: the event, the outcome, an error class at most. */
function logUnlessOk(event: string, { outcome, error }: CallEnded): void {
  if (outcome === OUTCOME_OK || outcome === OUTCOME_REPLAY) return;
  if (outcome !== OUTCOME_ERROR) {
    Logger.warn(JSON.stringify({ event: `${event}.refused`, outcome }), LOG_CONTEXT);
    return;
  }
  // The class name only: an error's message may quote buyer values.
  const errorClass = error instanceof Error ? error.name : typeof error;
  Logger.error(JSON.stringify({ event: `${event}.failed`, errorClass }), undefined, LOG_CONTEXT);
}

/**
 * The order-flow signals as OTel counters and histograms on the platform meter (D3418) and structured JSON log lines
 * with an `event` name (D3525): no-ops until an SDK is registered (ADR 0015), instruments taken on first use. Every
 * label is a closed set, and no line holds a name, phone, address or id. Every method goes through one guard, so a
 * failing meter or logger never changes an edit, a placement or a move.
 */
export class OtelOrderOpsSignals implements OrderFlowSignals, OrderMoveSignals {
  private instruments: Instruments | undefined;

  constructor(private readonly meterOf: () => Meter = () => metrics.getMeter(ORDER_OPS_METER_NAME)) {}

  traced<T>(name: string, work: () => Promise<T>, attributes: Readonly<Record<string, string>> = {}): Promise<T> {
    return trace.getTracer(ORDER_OPS_TRACER_NAME).startActiveSpan(name, { attributes }, async (span) => {
      try {
        return await work();
      } catch (error: unknown) {
        span.setStatus({ code: SpanStatusCode.ERROR });
        throw error;
      } finally {
        span.end();
      }
    });
  }

  editEnded({ outcome, kinds, seconds, drift, upsellSwitch, error }: EditEnded): void {
    this.guard((on) => {
      for (const kind of kinds.length === 0 ? [EDIT_KIND_NONE] : kinds) on.edits.add(1, { outcome, kind });
      on.editDuration.record(seconds, { outcome });
      if (upsellSwitch) on.upsellSwitches.add(1, { outcome });
      if (drift !== null) this.repriced(on, outcome, drift);
      logUnlessOk('order_ops.edit', { outcome, error });
    });
  }

  discountEnded(op: 'add' | 'remove', { outcome, error }: CallEnded): void {
    this.guard((on) => {
      on.manualDiscounts.add(1, { op, outcome });
      logUnlessOk('order_ops.discount', { outcome, error });
    });
  }

  mergeEnded({ outcome, error }: CallEnded): void {
    this.guard((on) => {
      on.merges.add(1, { outcome });
      logUnlessOk('order_ops.merge', { outcome, error });
    });
  }

  upsellOptionsEnded({ outcome, error }: CallEnded): void {
    this.guard((on) => {
      on.upsellOptions.add(1, { outcome });
      logUnlessOk('order_ops.upsell_options', { outcome, error });
    });
  }

  placementEnded(source: PlacementSource, { outcome, error }: CallEnded, seconds: number): void {
    this.guard((on) => {
      on.dashboardOrders.add(1, { source, outcome });
      on.placementDuration.record(seconds, { source, outcome });
      if (outcome === OUTCOME_REPLAY)
        Logger.info(JSON.stringify({ event: 'order_ops.placement.replayed', source }), LOG_CONTEXT);
      logUnlessOk('order_ops.placement', { outcome, error });
    });
  }

  moved({ from, to, actorKind, firstConfirm, cancelGroup, cancelSource }: MoveSignal): void {
    this.guard((on) => {
      on.transitions.add(1, { from, to, actor: actorKind });
      if (to === 'Confirmed') on.confirms.add(1, { kind: firstConfirm ? 'first' : 'repeat' });
      if (to === 'Cancelled') on.cancels.add(1, { reason_group: cancelGroup, source: cancelSource });
      if (from === 'Cancelled' && to === 'Pending') on.restores.add(1);
    });
  }

  usesMoved(direction: 'released' | 'retaken', offers: number, codes: number): void {
    this.guard((on) => {
      if (offers > 0) on.usesMoved.add(offers, { direction, kind: 'offer' });
      if (codes > 0) on.usesMoved.add(codes, { direction, kind: 'code' });
    });
  }

  restoreRefused(reason: string): void {
    this.guard((on) => {
      on.restoresRefused.add(1, { reason });
      Logger.warn(JSON.stringify({ event: 'order_ops.restore.refused', reason }), LOG_CONTEXT);
    });
  }

  preConfirmed(check: string, result: PreConfirmSignalResult): void {
    this.guard((on) => {
      on.preConfirm.add(1, { check, result });
    });
  }

  actionEnded(action: string, ok: boolean, seconds: number): void {
    this.guard((on) => {
      on.actionDuration.record(seconds, { action, outcome: ok ? OUTCOME_OK : OUTCOME_ERROR });
    });
  }

  dbConflicted(code: string): void {
    this.guard((on) => {
      const labels: OrderDbConflictLabels = { flow: 'action', outcome: 'gave_up' };
      on.dbConflicts.add(1, labels);
      Logger.warn(JSON.stringify({ event: ORDER_DB_CONFLICT_EVENT, ...labels, code }), LOG_CONTEXT);
    });
  }

  /** The re-price of an edit that reached the engine: its outcome, and the drift it found when there is one to measure. */
  private repriced(on: Instruments, outcome: string, drift: RepriceDrift): void {
    on.reprices.add(1, { outcome: outcome === OUTCOME_STALE ? OUTCOME_STALE : comparisonOf(drift) });
    if (drift === NO_PRICE_TODAY) return;
    on.repriceDrift.record(drift);
    if (drift !== 0) Logger.warn(JSON.stringify({ event: 'order_ops.reprice.drift', driftDzd: drift }), LOG_CONTEXT);
  }

  /** Records through the instruments; a failing meter is logged (its error class only) and never reaches the caller. */
  private guard(record: (on: Instruments) => void): void {
    try {
      this.instruments ??= instrumentsOn(this.meterOf());
      record(this.instruments);
    } catch (error: unknown) {
      const errorClass = error instanceof Error ? error.name : typeof error;
      Logger.warn(JSON.stringify({ event: 'order_ops.signals.failed', errorClass }), LOG_CONTEXT);
    }
  }
}

/** The one instance the plugin injects as `ORDER_OPS_SIGNALS`. */
export const orderOpsSignals = new OtelOrderOpsSignals();
