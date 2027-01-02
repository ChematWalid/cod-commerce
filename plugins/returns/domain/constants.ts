import type { ReturnState, ReturnView } from '@cod/shared';

export const STORE_HAS_OPEN_RETURNS_CODE = 'returns.store-has-open-returns';

/** The states that hold an order's goods for a return not finished yet: one such return per order (D5301). */
export const RETURNS_IN_PROGRESS: readonly ReturnState[] = ['planned', 'open'];

export const RETURNS_WITHOUT_UNITS: readonly ReturnState[] = ['void', 'reversed'];

/** The code of both timeline rows of an exchange delivered while its return could not reopen (R19). */
export const EXCHANGE_CONFLICT_CODE = 'return-not-reopened';

/** The states each tab of the returns page lists; planned and void returns are in none. */
export const RETURN_VIEW_STATES: Readonly<Record<ReturnView, readonly ReturnState[]>> = {
  'to-process': ['open'],
  processed: ['processed'],
  all: ['open', 'processed'],
};

/** The platform meter (ADR 0015). */
export const RETURNS_METER_NAME = 'cod-platform';
/** Labels stay closed sets: a mode, a kind, an outcome or a result, never an id. */
export const RETURNS_METRICS = {
  processed: 'returns_processed_total',
  units: 'return_units_total',
  exchanges: 'exchanges_total',
  opened: 'returns_opened_total',
  conflicts: 'returns_exchange_conflicts_total',
  reversed: 'returns_reversed_total',
  stockFailures: 'return_stock_failures_total',
  processDuration: 'return_process_duration_seconds',
  acceptances: 'returns_acceptances_total',
  arrivedFirst: 'returns_arrived_first_total',
} as const;
export const RETURNS_SPANS = {
  process: 'returns.process',
  exchange: 'returns.exchange',
  accept: 'returns.accept',
} as const;
export const RETURN_PROCESS_DURATION_BUCKETS_S = [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5];
