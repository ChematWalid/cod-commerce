import { ORDER_DB_CONFLICT_DESCRIPTION } from '@cod/shared';
import type { Counter, Histogram, Meter } from '@opentelemetry/api';
import { DRIFT_BUCKETS_DZD, FLOW_DURATION_BUCKETS_S, ORDER_OPS_METRICS as M } from '../../domain/signals/constants';

/** Every instrument of the order flows, created together on one meter. */
export interface Instruments {
  readonly edits: Counter;
  readonly reprices: Counter;
  readonly editDuration: Histogram;
  readonly repriceDrift: Histogram;
  readonly upsellOptions: Counter;
  readonly upsellSwitches: Counter;
  readonly manualDiscounts: Counter;
  readonly merges: Counter;
  readonly dashboardOrders: Counter;
  readonly placementDuration: Histogram;
  readonly transitions: Counter;
  readonly confirms: Counter;
  readonly cancels: Counter;
  readonly restores: Counter;
  readonly usesMoved: Counter;
  readonly restoresRefused: Counter;
  readonly preConfirm: Counter;
  readonly actionDuration: Histogram;
  readonly dbConflicts: Counter;
}

/** The instruments on `meter`; a histogram's unit is the one its name ends in, so Prometheus names it as declared. */
export function instrumentsOn(meter: Meter): Instruments {
  const counter = (name: string, description: string): Counter => meter.createCounter(name, { description });
  const seconds = (name: string, description: string): Histogram =>
    meter.createHistogram(name, {
      description,
      unit: 's',
      advice: { explicitBucketBoundaries: FLOW_DURATION_BUCKETS_S },
    });
  return {
    edits: counter(M.edits, 'Order edits by outcome, one per kind of change'),
    reprices: counter(M.reprices, 'Re-prices of an edited order: same total, changed total, or a stale expected total'),
    editDuration: seconds(M.editDuration, 'Time of one order edit, re-price and writes included'),
    repriceDrift: meter.createHistogram(M.repriceDrift, {
      description: 'Absolute DZD between an order total as stored and the same cart priced today',
      advice: { explicitBucketBoundaries: DRIFT_BUCKETS_DZD },
    }),
    upsellOptions: counter(M.upsellOptions, 'Upsell option lists served to an agent, by outcome'),
    upsellSwitches: counter(M.upsellSwitches, 'Upsell Switch edits (a quantity-only edit of a one-variant order)'),
    manualDiscounts: counter(M.manualDiscounts, 'Manual discounts added or removed, by outcome'),
    merges: counter(M.merges, 'Duplicate merges by outcome'),
    dashboardOrders: counter(M.dashboardOrders, 'Dashboard creates and duplicates, by outcome (replay: same key)'),
    placementDuration: seconds(M.placementDuration, 'Time of one dashboard create or duplicate'),
    transitions: counter(M.transitions, 'Order moves between states, by who moved them'),
    confirms: counter(M.confirms, 'Confirms: the first of an order, or a repeat after a restore'),
    cancels: counter(M.cancels, 'Cancels by reason group and source'),
    restores: counter(M.restores, 'Cancelled orders brought back to pending'),
    usesMoved: counter(M.usesMoved, 'Offer and code uses a cancel gave back or a restore took again'),
    restoresRefused: counter(M.restoresRefused, 'Restores refused at an offer limit or out of stock, by reason'),
    preConfirm: counter(M.preConfirm, 'Pre-confirm check answers by check and result'),
    actionDuration: seconds(M.actionDuration, 'Time of one order action request, by action and outcome'),
    dbConflicts: counter(M.dbConflicts, ORDER_DB_CONFLICT_DESCRIPTION),
  };
}
