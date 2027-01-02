import '@cod/plugin-inventory';
import { getMetadataArgsStorage, type QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { MissingPricesFilled1800800000000 } from '../../src/migrations/1800800000000-missing-prices-filled';

const ranBy = async (way: 'up' | 'down'): Promise<string[]> => {
  const statements: string[] = [];
  const runner = { query: (sql: string) => Promise.resolve(statements.push(sql)) } as unknown as QueryRunner;
  await new MissingPricesFilled1800800000000()[way](runner);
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

  it('takes the columns away only while no price was filled in anywhere', async () => {
    const [refusal, ...drops] = await ranBy('down');

    for (const table of TABLES) expect(refusal).toContain(`FROM "${table}" WHERE "costFilledAt" IS NOT NULL`);
    expect(refusal).toContain('RAISE EXCEPTION');
    expect(drops).toEqual(TABLES.map((table) => `ALTER TABLE "${table}" DROP COLUMN "costFilledAt"`));
  });
});
