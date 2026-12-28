import { shortOrderIdsSql } from '../../infrastructure/order-stock.sql';

interface PlanNode {
  readonly 'Node Type': string;
  readonly 'Relation Name'?: string;
  readonly 'Actual Rows': number;
  readonly 'Actual Loops': number;
  readonly 'Rows Removed by Filter'?: number;
  readonly Plans?: readonly PlanNode[];
}

type Sql = <T>(statement: string, parameters?: readonly unknown[]) => Promise<T[]>;

const nodesOf = (node: PlanNode): PlanNode[] => [node, ...(node.Plans ?? []).flatMap(nodesOf)];
const rowsReadBy = (node: PlanNode): number =>
  (node['Actual Rows'] + (node['Rows Removed by Filter'] ?? 0)) * node['Actual Loops'];

export async function shortOrdersPlan(sql: Sql, businessId: string, storeIds: readonly string[]) {
  const statement = shortOrderIdsSql({ businessId: '$1', among: 'own."storeId" = ANY($2::bigint[])' });
  const [explained] = await sql<{ 'QUERY PLAN': readonly { Plan: PlanNode }[] }>(
    `EXPLAIN (ANALYZE, FORMAT JSON) ${statement}`,
    [businessId, storeIds],
  );
  const plan = explained?.['QUERY PLAN'][0]?.Plan;
  if (plan === undefined) throw new Error('no plan');
  const nodes = nodesOf(plan);
  return {
    scannedWhole: nodes.filter((node) => node['Node Type'] === 'Seq Scan').map((node) => node['Relation Name']),
    rowsRead: (table: string): number =>
      nodes.filter((node) => node['Relation Name'] === table).reduce((sum, node) => sum + rowsReadBy(node), 0),
  };
}
