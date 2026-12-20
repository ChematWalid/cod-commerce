/** What a reclaim writes on the order (D4415). */
export interface ReclaimStep {
  readonly hops: number;
  readonly flagged: boolean;
  readonly reason: 'reclaim' | 'reclaim-kept';
  /** The clock restarts on both outcomes, so the next hop waits the full reclaim time again (B3). */
  readonly assignedAt: Date;
}

/**
 * One reclaim of a stale order: the hop counts whether the order `moved` to another member or was kept for lack of
 * one, and reaching `maxHops` flags it so reclaim stops taking it.
 */
export function reclaimStep(
  order: { readonly hops: number; readonly flagged: boolean },
  maxHops: number,
  moved: boolean,
  now: Date,
): ReclaimStep {
  const hops = order.hops + 1;
  return {
    hops,
    flagged: order.flagged || hops >= maxHops,
    reason: moved ? 'reclaim' : 'reclaim-kept',
    assignedAt: now,
  };
}
