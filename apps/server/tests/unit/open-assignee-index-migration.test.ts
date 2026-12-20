import { OPEN_ORDER_STATES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  CodOrderOpenAssigneeIndex1796200000001,
  OPEN_ASSIGNEE_STATES,
} from '../../src/migrations/1796200000001-cod-order-open-assignee-index';

/** The statements a migration step runs, in order. */
async function statementsOf(step: 'up' | 'down'): Promise<string[]> {
  const statements: string[] = [];
  const runner = { query: (sql: string) => Promise.resolve(statements.push(sql)) };
  await new CodOrderOpenAssigneeIndex1796200000001()[step](runner as never);
  return statements;
}

describe('the open assignee index migration (D4402, D4403)', () => {
  it('writes the open order states distribution counts as load (m11)', () => {
    // Assert
    expect(OPEN_ASSIGNEE_STATES).toEqual(OPEN_ORDER_STATES);
  });

  it('builds the partial index concurrently outside a transaction, after dropping a failed build', async () => {
    // Act
    const statements = await statementsOf('up');

    // Assert
    expect(new CodOrderOpenAssigneeIndex1796200000001().transaction).toBe(false);
    expect(statements).toEqual([
      'DROP INDEX CONCURRENTLY IF EXISTS "public"."cod_order_open_assignee"',
      `CREATE INDEX CONCURRENTLY "cod_order_open_assignee" ON "cod_order" ("businessId", "assigneeId") WHERE "status" IN ('Pending','Scheduled') AND "isSpam" = false`,
    ]);
  });

  it('drops it with a plain statement, as TypeORM reverts inside a transaction', async () => {
    // Act
    const statements = await statementsOf('down');

    // Assert
    expect(statements).toEqual(['DROP INDEX "public"."cod_order_open_assignee"']);
  });
});
