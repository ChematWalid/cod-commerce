type GivenRow = Readonly<Record<string, unknown>>;

export type GivenRows = Readonly<Record<string, readonly GivenRow[]>>;

type Sql = <T>(statement: string, parameters?: unknown[]) => Promise<T[]>;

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

export function sameNumbers(seed: number): (upTo: number) => number {
  let state = BigInt(seed);
  return (upTo) => {
    state = (state * FACTOR + STEP) % RANGE;
    return Number((state >> LOW_BITS) % BigInt(upTo + 1));
  };
}
