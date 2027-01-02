export interface PlanNode {
  readonly 'Node Type': string;
  readonly 'Index Name'?: string;
  readonly 'Relation Name'?: string;
  readonly 'Actual Rows': number;
  readonly 'Actual Loops': number;
  readonly 'Rows Removed by Filter'?: number;
  readonly Plans?: readonly PlanNode[];
}

type Sql = <T>(statement: string, parameters?: unknown[]) => Promise<T[]>;

export async function planOf(sql: Sql, [statement, parameters]: readonly [string, unknown[]]): Promise<PlanNode> {
  const [explained] = await sql<{ 'QUERY PLAN': readonly { Plan: PlanNode }[] }>(
    `EXPLAIN (ANALYZE, FORMAT JSON) ${statement}`,
    parameters,
  );
  const plan = explained?.['QUERY PLAN'][0]?.Plan;
  if (plan === undefined) throw new Error('no plan');
  return plan;
}

/** The rows a plan reads of `table`, its partitions included. */
export function rowsRead(node: PlanNode, table: string): number {
  const isRead = new RegExp(`^${table}(_p?\\d[\\d_]*)?$`, 'u').test(node['Relation Name'] ?? '');
  const own = isRead ? rowsOf(node) : 0;
  return (node.Plans ?? []).reduce((sum, child) => sum + rowsRead(child, table), own);
}

const rowsOf = ({ 'Actual Rows': rows, 'Actual Loops': loops, 'Rows Removed by Filter': removed = 0 }: PlanNode) =>
  (rows + removed) * loops;

export const mostRowsInAStep = (node: PlanNode): number =>
  Math.max(rowsOf(node), ...(node.Plans ?? []).map(mostRowsInAStep));

export const stepsOf = (node: PlanNode, depth = 0): string => {
  const { 'Node Type': type, 'Relation Name': table = '', 'Index Name': index = '' } = node;
  const step = `${'  '.repeat(depth)}${type} ${table} ${index}: ${String(rowsOf(node))} rows`;
  return [step, ...(node.Plans ?? []).map((child) => stepsOf(child, depth + 1))].join('\n');
};
