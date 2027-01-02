/** The SQL of an amount to share: each row's whole `weight`, the columns that tell one `amount` from another, and an order of its rows without ties. */
export interface SharedAmount {
  readonly amount: string;
  readonly weight: string;
  readonly among: string;
  readonly by: string;
}

/** What falls to a row of a whole `amount` shared by weight, as a whole number; the parts add up to it, below 0 too (D6408). Null where all weights are 0. */
export const shareSql = ({ amount, weight, among, by }: SharedAmount): string => {
  const all = `SUM(${weight}) OVER (PARTITION BY ${among})`;
  const soFar = `SUM(${weight}) OVER (PARTITION BY ${among} ORDER BY ${by} ROWS UNBOUNDED PRECEDING)`;
  const partOf = (weights: string): string => `div((${amount})::numeric * (${weights}), NULLIF(${all}, 0))`;
  return `(${partOf(soFar)} - ${partOf(`${soFar} - (${weight})`)})::bigint`;
};
