import '@cod/plugin-carriers';
import '@cod/plugin-order-intake';
import { getMetadataArgsStorage, type QueryRunner } from 'typeorm';
import { beforeAll, describe, expect, it } from 'vitest';
import { FoundParcelOrder1799810000000 } from '../../src/migrations/1799810000000-found-parcel-order';
import { FoundParcelOrderChecked1799810000001 } from '../../src/migrations/1799810000001-found-parcel-order-checked';

const statements: string[] = [];

beforeAll(async () => {
  const runner = { query: (sql: string) => Promise.resolve(statements.push(sql)) } as unknown as QueryRunner;
  await new FoundParcelOrder1799810000000().up(runner);
  await new FoundParcelOrderChecked1799810000001().up(runner);
});

describe('the migrations of the order of a found parcel', () => {
  it.each([
    ['cod_order', 'CHK_cod_order_found_parcel_of'],
    ['parcel', 'CHK_parcel_own_order'],
  ])('adds the check of %s as the entity has it, then asks the old rows', (table, name) => {
    const expression = getMetadataArgsStorage().checks.find((check) => check.name === name)?.expression;

    expect(statements.join('\n')).toContain(`CONSTRAINT "${name}" CHECK (${String(expression)}) NOT VALID`);
    expect(statements).toContain(`ALTER TABLE "${table}" VALIDATE CONSTRAINT "${name}"`);
  });

  it.each([
    ['cod_order', 'cod_order_found_parcels_of'],
    ['parcel', 'parcel_own_order'],
  ])('builds the index of %s as the entity has it, without stopping writes', (table, name) => {
    const index = getMetadataArgsStorage().indices.find((found) => found.name === name);
    const columns = (index?.columns as string[]).map((column) => `"${column}"`).join(', ');
    const kind = index?.unique === true ? 'UNIQUE INDEX' : 'INDEX';

    expect(statements).toContain(
      `CREATE ${kind} CONCURRENTLY "${name}" ON "${table}" (${columns}) WHERE ${String(index?.where)}`,
    );
  });
});
