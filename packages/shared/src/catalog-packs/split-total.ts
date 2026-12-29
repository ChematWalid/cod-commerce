const NOTHING = BigInt(0);

/** A whole `total` shared out by `weights`: each share rounded down, the rest to the first, all of it when every weight is 0. */
export function splitTotal(total: number, weights: readonly number[]): readonly number[] {
  const parts = weights.map((weight) => BigInt(weight));
  const whole = parts.reduce((sum, part) => sum + part, NOTHING);
  const shares = parts.map((part) => (whole === NOTHING ? 0 : Number((BigInt(total) * part) / whole)));
  const rest = shares.reduce((left, share) => left - share, total);
  return shares.map((share, index) => (index === 0 ? share + rest : share));
}
