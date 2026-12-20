import type { Counter, Histogram, Meter } from '@opentelemetry/api';
import { ASSIGN_DURATION_BUCKETS_S, DISTRIBUTION_METRICS as M, RECLAIM_RUN_BUCKETS_S } from '../../domain/constants';

/** Every instrument of order distribution, created together on one meter. */
export interface Instruments {
  readonly assignments: Counter;
  readonly noneEligible: Counter;
  readonly memberSkips: Counter;
  readonly assignDuration: Histogram;
  readonly manualItems: Counter;
  readonly reclaims: Counter;
  readonly reclaimRunDuration: Histogram;
  readonly settingsInvalid: Counter;
}

/** The instruments on `meter`; a histogram's unit is the one its name ends in, so Prometheus names it as declared. */
export function instrumentsOn(meter: Meter): Instruments {
  const counter = (name: string, description: string): Counter => meter.createCounter(name, { description });
  const seconds = (name: string, description: string, buckets: number[]): Histogram =>
    meter.createHistogram(name, { description, unit: 's', advice: { explicitBucketBoundaries: buckets } });
  return {
    assignments: counter(M.assignments, 'Orders handed to a member, by kind, reason and mode'),
    noneEligible: counter(M.noneEligible, 'Automatic picks that found no eligible member, by mode'),
    memberSkips: counter(M.memberSkips, 'Members an automatic pick passed over, by reason'),
    assignDuration: seconds(M.assignDuration, 'Order placed to assignee written', ASSIGN_DURATION_BUCKETS_S),
    manualItems: counter(M.manualItems, 'Orders of a manual or bulk assign, by outcome'),
    reclaims: counter(M.reclaims, 'Reclaimed orders by outcome'),
    reclaimRunDuration: seconds(M.reclaimRunDuration, 'One reclaim run, every business', RECLAIM_RUN_BUCKETS_S),
    settingsInvalid: counter(M.settingsInvalid, 'Orders left unassigned for settings that no longer parse'),
  };
}
