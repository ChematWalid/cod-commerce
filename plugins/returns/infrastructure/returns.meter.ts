import { ARRIVED_FIRST, type ArrivedFirst, quietly, RETURN_KINDS } from '@cod/shared';
import { type Counter, type Histogram, type Meter, metrics } from '@opentelemetry/api';
import { RETURN_PROCESS_DURATION_BUCKETS_S, RETURNS_METER_NAME, RETURNS_METRICS as M } from '../domain/constants';
import type { AcceptanceAction, AcceptanceEnd } from '../domain/ports/acceptance.port';
import type { ArrivedFirstEnd, ProcessMode, ProcessOutcome } from '../domain/ports/return-processing.port';
import type { OpenFailure } from '../domain/ports/returned-orders.port';
import type { StockMove } from '../domain/ports/returned-stock.port';

type Outcome = ProcessOutcome['outcome'];

const OPENED_KINDS: readonly OpenFailure['kind'][] = RETURN_KINDS;
const ACCEPTANCE_ACTIONS: readonly AcceptanceAction[] = ['record', 'correct', 'undo'];
const STOCK_MOVES: readonly StockMove[] = ['processed', 'reversed'];
const MODES: readonly ProcessMode[] = ['single', 'bulk'];
/** `unknown`: a request that failed before its return was read. */
const PROCESSED_KINDS = [...RETURN_KINDS, 'unknown'] as const;

interface Instruments {
  readonly processed: Counter;
  readonly units: Counter;
  readonly exchanges: Counter;
  readonly opened: Counter;
  readonly conflicts: Counter;
  readonly reversed: Counter;
  readonly stockFailures: Counter;
  readonly acceptances: Counter;
  readonly arrivedFirst: Counter;
  readonly processDuration: Histogram;
}

function instrumentsOn(meter: Meter): Instruments {
  const counter = (name: string, description: string): Counter => meter.createCounter(name, { description });
  return {
    processed: counter(M.processed, 'Requests to process a return, by mode, kind and outcome'),
    units: counter(M.units, 'Units of processed returns, by where they went'),
    exchanges: counter(M.exchanges, 'Requests to place an exchange, by outcome'),
    opened: counter(M.opened, 'Returns opened or not, by kind and outcome'),
    conflicts: counter(M.conflicts, 'Exchanges that no longer fit what came back of their original'),
    reversed: counter(M.reversed, 'Processed returns undone because their goods never came back, by kind'),
    stockFailures: counter(M.stockFailures, 'Returns rolled back because their stock could not move, by move'),
    acceptances: counter(M.acceptances, 'Requests to say what a buyer kept, by action and outcome'),
    arrivedFirst: counter(M.arrivedFirst, 'Requests to say which unit arrived first, by choice and outcome'),
    processDuration: meter.createHistogram(M.processDuration, {
      description: 'One request to process a return',
      unit: 's',
      advice: { explicitBucketBoundaries: RETURN_PROCESS_DURATION_BUCKETS_S },
    }),
  };
}

/** The returns counters and histogram. A failing meter never reaches the caller. */
export class ReturnsMeter {
  private instruments: Instruments | undefined;

  /** Starts the alerted series at 0: `increase()` misses the first event of a series born with it. */
  start(): void {
    this.record((on) => {
      on.conflicts.add(0);
      for (const move of STOCK_MOVES) on.stockFailures.add(0, { move });
      for (const kind of OPENED_KINDS) on.opened.add(0, { kind, outcome: 'failed' });
      for (const action of ACCEPTANCE_ACTIONS) on.acceptances.add(0, { action, outcome: 'failed' });
      for (const first of ARRIVED_FIRST) on.arrivedFirst.add(0, { first, outcome: 'failed' });
      for (const mode of MODES) {
        for (const kind of PROCESSED_KINDS) on.processed.add(0, { mode, kind, outcome: 'failed' });
      }
    });
  }

  processed(mode: ProcessMode, end: ProcessOutcome): void {
    this.record((on) => {
      on.processed.add(1, { mode, kind: end.kind ?? 'unknown', outcome: end.outcome });
      if (end.outcome !== 'ok') return;
      for (const [result, count] of Object.entries({ ...end.units })) {
        if (count > 0) on.units.add(count, { result });
      }
    });
  }

  timed(seconds: number, outcome: Outcome): void {
    this.record((on) => {
      on.processDuration.record(seconds, { outcome });
    });
  }

  opened(kind: OpenFailure['kind'], outcome: Outcome): void {
    this.record((on) => {
      on.opened.add(1, { kind, outcome });
    });
  }

  exchanged(outcome: Outcome): void {
    this.record((on) => {
      on.exchanges.add(1, { outcome });
    });
  }

  accepted(action: AcceptanceAction, outcome: AcceptanceEnd['outcome']): void {
    this.record((on) => {
      on.acceptances.add(1, { action, outcome });
    });
  }

  arrivedFirst(first: ArrivedFirst, outcome: ArrivedFirstEnd['outcome']): void {
    this.record((on) => {
      on.arrivedFirst.add(1, { first, outcome });
    });
  }

  conflicted(): void {
    this.record((on) => {
      on.conflicts.add(1);
    });
  }

  reversed(kind: OpenFailure['kind']): void {
    this.record((on) => {
      on.reversed.add(1, { kind });
    });
  }

  stockFailed(move: StockMove): void {
    this.record((on) => {
      on.stockFailures.add(1, { move });
    });
  }

  private record(write: (on: Instruments) => void): void {
    quietly(() => {
      this.instruments ??= instrumentsOn(metrics.getMeter(RETURNS_METER_NAME));
      write(this.instruments);
    });
  }
}
