import type { QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { OrderItemComponent1799500000001 } from '../../src/migrations/1799500000001-order-item-component';

async function reverted(heldRows: readonly unknown[]) {
  const statements: string[] = [];
  const query = (statement: string) => {
    statements.push(statement);
    return Promise.resolve(heldRows);
  };
  const refusal = await new OrderItemComponent1799500000001().down({ query } as unknown as QueryRunner).then(
    () => null,
    (error: unknown) => (error as Error).message,
  );
  return { refusal, changes: statements.filter((statement) => !statement.startsWith('SELECT')) };
}

describe('reverting what a pack order holds', () => {
  it('is refused, and changes nothing, while an order holds a pack', async () => {
    const { refusal, changes } = await reverted([{ '?column?': 1 }]);

    expect(refusal).toContain('orders that hold packs exist');
    expect(changes).toEqual([]);
  });

  it('drops the table and the column when none does', async () => {
    const { refusal, changes } = await reverted([]);

    expect(refusal).toBeNull();
    expect(changes).toHaveLength(2);
  });
});
