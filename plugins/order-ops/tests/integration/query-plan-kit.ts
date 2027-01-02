import type { INestApplication } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import { vi } from 'vitest';

interface PlanNode {
  readonly 'Node Type': string;
  readonly 'Relation Name'?: string;
  readonly 'Actual Rows': number;
  readonly 'Actual Loops': number;
  readonly 'Rows Removed by Filter'?: number;
  readonly Plans?: readonly PlanNode[];
}

const LISTED_BY_STOCK = '"isShort"';
const nodesOf = (node: PlanNode): PlanNode[] => [node, ...(node.Plans ?? []).flatMap(nodesOf)];
const rowsReadBy = (node: PlanNode): number =>
  (node['Actual Rows'] + (node['Rows Removed by Filter'] ?? 0)) * node['Actual Loops'];

export async function planOfList<Answer>(
  app: INestApplication,
  request: () => Promise<Answer>,
  listedBy = LISTED_BY_STOCK,
) {
  const database = app.get(TransactionalConnection).rawConnection;
  const logged = vi.spyOn(database.logger, 'logQuery');
  const answer = await request();
  const [statement, parameters] = logged.mock.calls.find(([sql]) => sql.includes(listedBy)) ?? [];
  logged.mockRestore();
  if (statement === undefined) throw new Error(`no list was read by ${listedBy}`);
  const [explained] = await database.query<{ 'QUERY PLAN': readonly { Plan: PlanNode }[] }[]>(
    `EXPLAIN (ANALYZE, FORMAT JSON) ${statement}`,
    parameters as unknown[],
  );
  const root = explained?.['QUERY PLAN'][0]?.Plan;
  if (root === undefined) throw new Error('no plan');
  const nodes = nodesOf(root);
  const plan = {
    scannedWhole: nodes.filter((node) => node['Node Type'] === 'Seq Scan').map((node) => node['Relation Name']),
    rowsRead: (table: string): number =>
      nodes.filter((node) => node['Relation Name'] === table).reduce((sum, node) => sum + rowsReadBy(node), 0),
  };
  return { answer, plan };
}
