/** A member a pick may choose, with their current open orders. */
export interface Candidate {
  readonly administratorId: string;
  readonly openCount: number;
}

const byId = (a: Candidate, b: Candidate): number => {
  const left = BigInt(a.administratorId);
  const right = BigInt(b.administratorId);
  return left === right ? 0 : left < right ? -1 : 1;
};

/** Evenly (D4409): the candidate with the fewest open orders, a tie going to the lowest administrator id. */
export function pickEvenly(candidates: readonly Candidate[]): Candidate | undefined {
  return candidates.toSorted((a, b) => a.openCount - b.openCount || byId(a, b))[0];
}

/**
 * In turn (D4409): the first candidate whose administrator id is above `pointer`, wrapping to the lowest; load is
 * ignored. A pointer that is no longer a candidate still marks the place in the cycle.
 */
export function pickInTurn(candidates: readonly Candidate[], pointer: string | null): Candidate | undefined {
  const sorted = candidates.toSorted(byId);
  if (pointer === null) return sorted[0];
  const after = BigInt(pointer);
  return sorted.find(({ administratorId }) => BigInt(administratorId) > after) ?? sorted[0];
}
