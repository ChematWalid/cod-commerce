import type { QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { OrderItemComponent1799500000001 } from '../../src/migrations/1799500000001-order-item-component';

async function reverted({ isHeld }: { readonly isHeld: boolean }) {
  const statements: string[] = [];
  const query = (statement: string) => {
    statements.push(statement);
    return isHeld && statement.startsWith('DO ') ? Promise.reject(new Error(statement)) : Promise.resolve([]);
  };
  const refusal = await new OrderItemComponent1799500000001().down({ query } as unknown as QueryRunner).then(
    () => null,
    (error: unknown) => (error as Error).message,
  );
  return { refusal, changes: statements.filter((statement) => !statement.startsWith('DO ')) };
}

describe('reverting what a pack order holds', () => {
  it('is refused, and changes nothing, while an order holds a pack', async () => {
    const { refusal, changes } = await reverted({ isHeld: true });

    expect(refusal).toContain('orders that hold packs');
    expect(changes).toEqual([]);
  });

  it('drops the table and the column when none does', async () => {
    const { refusal, changes } = await reverted({ isHeld: false });

    expect(refusal).toBeNull();
    expect(changes).toHaveLength(2);
  });
});
