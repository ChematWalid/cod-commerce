import { COD_ORDER_STATES } from '@cod/shared';

/** One order as the read model and Vendure each hold it: ids as decimal strings, never a name or a phone. */
export interface OrderStatePair {
  readonly orderId: string;
  readonly businessId: string;
  /** `cod_order.status`. */
  readonly codStatus: string;
  /** The Vendure order's `state`. */
  readonly vendureState: string;
}

const COD_STATES: readonly string[] = COD_ORDER_STATES;

/**
 * The pairs whose `cod_order.status` differs from the Vendure order state (ADR 0009 Consequences). An order in a Vendure
 * state outside the COD states (a modification in flight) is not mirrored by the row and is skipped, not reported.
 */
export function driftOf(rows: readonly OrderStatePair[]): OrderStatePair[] {
  return rows.filter((row) => COD_STATES.includes(row.vendureState) && row.codStatus !== row.vendureState);
}
