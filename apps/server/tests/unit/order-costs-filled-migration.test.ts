import '@cod/plugin-inventory';
import { getMetadataArgsStorage, type QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { OrderCostsFilled1800300000001 } from '../../src/migrations/1800300000001-order-costs-filled';

const ranBy = async (way: 'up' | 'down'): Promise<string[]> => {
  const statements: string[] = [];
  const runner = { query: (sql: string) => Promise.resolve(statements.push(sql)) } as unknown as QueryRunner;
  await new OrderCostsFilled1800300000001()[way](runner);
  return statements;
};

describe('the migration that lets past orders take a buy price', () => {
  it.each(['goods_move', 'goods_out'])('writes the price check of %s as the entity has it', async (table) => {
    const name = `CHK_${table}_cost`;
    const check = getMetadataArgsStorage().checks.find((each) => each.name === name);
    const statements = await ranBy('up');

    expect(statements).toContain(
      `ALTER TABLE "${table}" DROP CONSTRAINT IF EXISTS "${name}", ADD CONSTRAINT "${name}" CHECK (${String(check?.expression)}) NOT VALID`,
    );
    expect(statements).toContain(`ALTER TABLE "${table}" VALIDATE CONSTRAINT "${name}"`);
  });

  it('goes back only while no price was set on a past order', async () => {
    const [first] = await ranBy('down');

    expect(first).toContain('"costFilledAt" IS NOT NULL');
    expect(first).toContain('RAISE EXCEPTION');
  });
});
