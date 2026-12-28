import type { QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { ReturnItemComponent1799500000004 } from '../../src/migrations/1799500000004-return-item-component';

async function reverted(packedRows: readonly unknown[]) {
  const statements: string[] = [];
  const query = (statement: string) => {
    statements.push(statement);
    return Promise.resolve(packedRows);
  };
  const refusal = await new ReturnItemComponent1799500000004().down({ query } as unknown as QueryRunner).then(
    () => null,
    (error: unknown) => (error as Error).message,
  );
  return { refusal, changes: statements.filter((statement) => !statement.startsWith('SELECT')) };
}

describe('reverting the products of a pack in a return', () => {
  it('is refused, and changes nothing, while a return names one', async () => {
    const { refusal, changes } = await reverted([{ '?column?': 1 }]);

    expect(refusal).toContain('returns of single products of a pack exist');
    expect(changes).toEqual([]);
  });

  it('puts the old index back when none does', async () => {
    const { refusal, changes } = await reverted([]);

    expect(refusal).toBeNull();
    expect(changes.join()).toContain('CREATE UNIQUE INDEX "return_record_item_line"');
  });
});
