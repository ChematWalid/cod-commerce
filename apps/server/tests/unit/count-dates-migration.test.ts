import type { QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { CountDates1800900000002 } from '../../src/migrations/1800900000002-count-dates';

async function statementsOf(direction: 'up' | 'down'): Promise<string[]> {
  const statements: string[] = [];
  const queryRunner = { query: (sql: string) => Promise.resolve(void statements.push(sql)) } as unknown as QueryRunner;
  await new CountDates1800900000002()[direction](queryRunner);
  return statements;
}

describe('the migration that keeps the day of each last count', () => {
  it('adds both days, then reads those of earlier counts from the journal', async () => {
    const [item, location, ...filled] = await statementsOf('up');

    expect([item, location].map((sql) => sql?.includes('NOT NULL DEFAULT now()'))).toEqual([true, true]);
    expect(filled.map((sql) => /UPDATE "(\w+)"/u.exec(sql)?.[1])).toEqual(['inventory_item', 'shelf_count']);
  });

  it('takes both away again, once it is sure that nothing was counted', async () => {
    const [refusal, ...drops] = await statementsOf('down');

    expect(refusal).toContain('RAISE EXCEPTION');
    expect(drops).toEqual([
      'ALTER TABLE "shelf_count" DROP COLUMN "lastCountAt"',
      'ALTER TABLE "inventory_item" DROP COLUMN "lastWholeCountAt"',
    ]);
  });
});
