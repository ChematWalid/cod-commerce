import type { QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { OrderItemsPermission1799500000003 } from '../../src/migrations/1799500000003-order-items-permission';

function aRecordingRunner() {
  const statements: string[] = [];
  const query = (sql: string): Promise<void> => {
    statements.push(sql.replaceAll(/\s+/g, ' ').trim());
    return Promise.resolve();
  };
  return { runner: { query } as unknown as QueryRunner, statements };
}

describe('the migration of the key for the products of an order (D6726)', () => {
  it('adds the key once to every custom role that may edit orders', async () => {
    const { runner, statements } = aRecordingRunner();

    await new OrderItemsPermission1799500000003().up(runner);

    expect(statements).toHaveLength(1);
    expect(statements[0]).toContain(`array_append("permissions", 'orders.items.edit')`);
    expect(statements[0]).toContain(`"builtInKey" IS NULL`);
    expect(statements[0]).toContain(`'orders.edit' = ANY("permissions")`);
    expect(statements[0]).toContain(`NOT 'orders.items.edit' = ANY("permissions")`);
  });

  it('takes the key out of the custom roles on the way back', async () => {
    const { runner, statements } = aRecordingRunner();

    await new OrderItemsPermission1799500000003().down(runner);

    expect(statements).toHaveLength(1);
    expect(statements[0]).toContain(`array_remove("permissions", 'orders.items.edit')`);
    expect(statements[0]).toContain(`"builtInKey" IS NULL`);
  });
});
