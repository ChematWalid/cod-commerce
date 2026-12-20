import { apiStatusOf, type CodOrderState, type OrderStatus } from '@cod/shared';

/** One status change of an order, as an `order_event` row of kind `status` records it. */
export interface StatusChange {
  readonly at: Date;
  readonly to: CodOrderState;
}

/** One stage of `statusHistory` (data-model.md "Order (dashboard)"): when it began, its API status, its length in ms. */
export interface StatusStage {
  readonly date: Date;
  readonly status: OrderStatus;
  readonly duration: number;
}

/**
 * The order's `statusHistory`: a first `pending` stage from `createdAt` (intake writes no status event, D4107), then
 * one stage per change. A stage lasts until the next one begins; the current stage is open and lasts until `now`.
 */
export function statusHistoryOf(createdAt: Date, changes: readonly StatusChange[], now: Date): StatusStage[] {
  const starts = [
    { at: createdAt, to: 'Pending' as const },
    ...[...changes].sort((a, b) => a.at.getTime() - b.at.getTime()),
  ];
  return starts.map((start, index) => {
    const end = starts[index + 1]?.at ?? now;
    // Hosts' clocks can disagree by a little: a stage never lasts less than nothing.
    const duration = Math.max(0, end.getTime() - start.at.getTime());
    return { date: start.at, status: apiStatusOf(start.to), duration };
  });
}
