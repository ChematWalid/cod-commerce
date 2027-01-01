type GivenRow = Readonly<Record<string, unknown>>;

/** Rows by the table they stand in for. */
export type GivenRows = Readonly<Record<string, readonly GivenRow[]>>;

type Sql = <T>(statement: string, parameters?: unknown[]) => Promise<T[]>;

/** Runs a query over `rows` in place of the tables they name, each column with the type it has in its table; a column left out is null. */
export const overRows =
  (sql: Sql) =>
  <T>(query: string, parameters: readonly unknown[], rows: GivenRows): Promise<T[]> => {
    const given = `$${String(parameters.length + 1)}::jsonb`;
    const tables = Object.keys(rows).map(
      (table) => `${table} AS (SELECT * FROM jsonb_populate_recordset(NULL::${table}, ${given} -> '${table}'))`,
    );
    return sql<T>(`WITH ${tables.join(', ')} SELECT * FROM (${query}) answer`, [...parameters, JSON.stringify(rows)]);
  };

const [FACTOR, STEP, RANGE] = [1_103_515_245n, 12_345n, 2_147_483_648n];
const LOW_BITS = 16n;

/** Whole numbers from 0 up to the one asked for, always the same ones for the same `seed`. */
export function sameNumbers(seed: number): (upTo: number) => number {
  let state = BigInt(seed);
  return (upTo) => {
    state = (state * FACTOR + STEP) % RANGE;
    return Number((state >> LOW_BITS) % BigInt(upTo + 1));
  };
}
