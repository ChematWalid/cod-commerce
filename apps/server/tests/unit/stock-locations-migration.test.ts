import { InventoryPlugin } from '@cod/plugin-inventory';
import { getMetadataArgsStorage, type QueryRunner } from 'typeorm';
import { beforeAll, describe, expect, it } from 'vitest';
import { StockLocations1799600000000 } from '../../src/migrations/1799600000000-stock-locations';

type EntityClass = abstract new (...args: never[]) => object;

const TABLES = ['inventory_location', 'inventory_elsewhere'];
const storage = getMetadataArgsStorage();
const statements: string[] = [];

const tableOf = (target: unknown): string | undefined => {
  const registered = Reflect.getMetadata('entities', InventoryPlugin) as EntityClass[];
  if (!registered.some((entity) => entity === target)) return undefined;
  return TABLES.find((name) => name === storage.tables.find((table) => table.target === target)?.name);
};

beforeAll(async () => {
  const runner = { query: (sql: string) => Promise.resolve(statements.push(sql)) } as unknown as QueryRunner;
  await new StockLocations1799600000000().up(runner);
});

describe('the stock locations migration', () => {
  it('makes every check of the entities as they write it', () => {
    const checks = storage.checks.flatMap(({ target, name, expression }) => {
      const table = tableOf(target);
      return table === undefined ? [] : [{ table, sql: `CONSTRAINT "${String(name)}" CHECK (${expression})` }];
    });

    expect(checks).toHaveLength(8);
    for (const { table, sql } of checks) {
      expect(statements.find((statement) => statement.startsWith(`CREATE TABLE "${table}"`))).toContain(sql);
    }
  });

  it('makes every named index of the entities, with its condition', () => {
    const indexes = storage.indices.flatMap(({ target, name, columns, unique, where }) => {
      const table = tableOf(target);
      if (table === undefined || !Array.isArray(columns)) return [];
      const kind = unique === true ? 'UNIQUE INDEX' : 'INDEX';
      const listed = columns.map((column) => `"${column}"`).join(', ');
      return [
        `CREATE ${kind} "${String(name)}" ON "${table}" (${listed})${where === undefined ? '' : ` WHERE ${where}`}`,
      ];
    });

    expect(indexes).toHaveLength(5);
    expect(statements).toEqual(expect.arrayContaining(indexes));
  });

  it('gives the stores their location once no other store can be added', () => {
    const [lock, seed] = statements.slice(-2);

    expect(lock).toContain('LOCK TABLE "store"');
    expect(seed).toContain('INSERT INTO "inventory_location"');
  });
});
