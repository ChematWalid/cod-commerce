import { useState } from 'react';
import { freshTotalOf } from '../model/upsell';

/**
 * The order total a dialog's write sends as `expectedTotal` (D4301): the one on screen, then the fresh one a
 * stale-total refusal names, so saving again applies the change to the total the agent was just shown. `stale` is that
 * fresh total while the last refusal was a stale total, null otherwise.
 */
export function useSeenTotal(total: number) {
  const [fresh, setFresh] = useState<number | null>(null);
  const [stale, setStale] = useState<number | null>(null);
  return {
    expectedTotal: fresh ?? total,
    stale,
    onRefused: (error: unknown): void => {
      const next = freshTotalOf(error)?.total ?? null;
      setStale(next);
      if (next !== null) setFresh(next);
    },
  };
}
