/** What a reclaim writes on the order (D4415). */
export interface ReclaimStep {
  readonly hops: number;
  readonly flagged: boolean;
  readonly reason: 'reclaim' | 'reclaim-kept';
  /** The clock restarts on both outcomes, so the next hop waits the full reclaim time again (B3). */
  readonly assignedAt: Date;
}

/** When an order's reclaim clock started (D4413, m7): the later of assigned and touched, else placed. */
export function clockStartOf(order: {
  readonly assignedAt: Date | null;
  readonly lastTouchedAt: Date | null;
  readonly createdAt: Date;
}): Date {
  const starts = [order.assignedAt, order.lastTouchedAt].filter((at): at is Date => at !== null);
  if (starts.length === 0) return order.createdAt;
  return new Date(Math.max(...starts.map((at) => at.getTime())));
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
