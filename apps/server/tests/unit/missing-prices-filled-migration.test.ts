import '@cod/plugin-inventory';
import { getMetadataArgsStorage, type QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { MissingPricesFilled1800600000000 } from '../../src/migrations/1800600000000-missing-prices-filled';

const ranBy = async (way: 'up' | 'down'): Promise<string[]> => {
  const statements: string[] = [];
  const runner = { query: (sql: string) => Promise.resolve(statements.push(sql)) } as unknown as QueryRunner;
  await new MissingPricesFilled1800600000000()[way](runner);
  return statements;
};
const TABLES = ['inventory_movement', 'packaging_use', 'goods_out'];

describe('the migration that keeps when a missing buy price was filled in', () => {
  it.each(TABLES)('adds to %s the column its entity has', async (table) => {
    const { tables, columns } = getMetadataArgsStorage();
    const entity = tables.find(({ name }) => name === table)?.target;
    const column = columns.find(({ target, propertyName }) => target === entity && propertyName === 'costFilledAt');

    expect(column?.options).toMatchObject({ type: 'timestamptz', nullable: true });
    expect(await ranBy('up')).toContain(`ALTER TABLE "${table}" ADD "costFilledAt" TIMESTAMP WITH TIME ZONE`);
  });

  it('takes a column away only while no price was filled in there', async () => {
    const statements = await ranBy('down');

    expect(statements).toHaveLength(2 * TABLES.length);
    for (const [at, table] of TABLES.entries()) {
      expect(statements[2 * at]).toContain(`FROM "${table}" WHERE "costFilledAt" IS NOT NULL`);
      expect(statements[2 * at]).toContain('RAISE EXCEPTION');
      expect(statements[2 * at + 1]).toBe(`ALTER TABLE "${table}" DROP COLUMN "costFilledAt"`);
    }
  });
});
