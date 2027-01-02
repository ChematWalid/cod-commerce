import type { QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { ReturnItemComponent1799500000004 } from '../../src/migrations/1799500000004-return-item-component';

async function reverted({ isHeld, hasColumn = true }: { readonly isHeld: boolean; readonly hasColumn?: boolean }) {
  const statements: string[] = [];
  const query = (statement: string) => {
    statements.push(statement);
    return isHeld && statement.startsWith('DO ') ? Promise.reject(new Error(statement)) : Promise.resolve([]);
  };
  const refusal = await new ReturnItemComponent1799500000004()
    .down({ query, hasColumn: () => Promise.resolve(hasColumn) } as unknown as QueryRunner)
    .then(
      () => null,
      (error: unknown) => (error as Error).message,
    );
  const changes = statements.filter((statement) => !statement.startsWith('DO '));
  return { refusal, changes, checks: statements.length - changes.length };
}

describe('reverting the products of a pack in a return', () => {
  it('is refused, and changes nothing, while a return names one', async () => {
    const { refusal, changes } = await reverted({ isHeld: true });

    expect(refusal).toContain('returns of single products of a pack');
    expect(changes).toEqual([]);
  });

  it('puts the old index back when none does', async () => {
    const { refusal, changes } = await reverted({ isHeld: false });

    expect(refusal).toBeNull();
    expect(changes.join()).toContain('CREATE UNIQUE INDEX "return_record_item_line"');
  });

  it('runs again after it was interrupted, also once the column is gone', async () => {
    const { refusal, changes, checks } = await reverted({ isHeld: false, hasColumn: false });

    expect(refusal).toBeNull();
    expect(checks).toBe(0);
    expect(changes[0]).toBe('DROP INDEX IF EXISTS "return_record_item_line"');
    for (const statement of changes.filter((change) => !change.startsWith('CREATE'))) {
      expect(statement).toContain('IF EXISTS');
    }
  });
});
