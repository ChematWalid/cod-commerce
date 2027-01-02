import { InventoryPlugin, STORE_FIRST_LOCATION_SQL } from '@cod/plugin-inventory';
import { getMetadataArgsStorage, type QueryRunner } from 'typeorm';
import { beforeAll, describe, expect, it } from 'vitest';
import { StockLocations1799600000000 } from '../../src/migrations/1799600000000-stock-locations';

type EntityClass = abstract new (...args: never[]) => object;

const TABLES = ['inventory_location', 'inventory_elsewhere'];
const storage = getMetadataArgsStorage();
const statements: string[] = [];
const undone: string[] = [];

const tableOf = (target: unknown): string | undefined => {
  const registered = Reflect.getMetadata('entities', InventoryPlugin) as EntityClass[];
  if (!registered.some((entity) => entity === target)) return undefined;
  return TABLES.find((name) => name === storage.tables.find((table) => table.target === target)?.name);
};

beforeAll(async () => {
  const runnerInto = (list: string[]) =>
    ({ query: (sql: string) => Promise.resolve(list.push(sql)) }) as unknown as QueryRunner;
  await new StockLocations1799600000000().up(runnerInto(statements));
  await new StockLocations1799600000000().down(runnerInto(undone));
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

    expect(indexes).toHaveLength(6);
    expect(statements).toEqual(expect.arrayContaining(indexes));
  });

  it('makes the trigger the plugin exports before it gives the stores there are their location', () => {
    expect(statements.slice(-3, -1)).toEqual([...STORE_FIRST_LOCATION_SQL]);
    expect(statements.at(-1)).toMatch(/^INSERT INTO "inventory_location"[^;]+FROM "store"$/);
  });

  it('takes the trigger off the stores before the tables it writes to', () => {
    expect(undone.slice(1)).toEqual([
      'DROP TRIGGER "store_first_location" ON "store"',
      'DROP FUNCTION store_first_location()',
      'DROP TABLE "inventory_elsewhere"',
      'DROP TABLE "inventory_location"',
    ]);
  });
});
