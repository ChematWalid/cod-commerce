import { InventoryPlugin, MOVEMENT_PLACES_ADD_UP_SQL } from '@cod/plugin-inventory';
import { getMetadataArgsStorage, type QueryRunner } from 'typeorm';
import { beforeAll, describe, expect, it } from 'vitest';
import { GoodsPlaces1799610000000 } from '../../src/migrations/1799610000000-goods-places';

type EntityClass = abstract new (...args: never[]) => object;

const TABLES = ['movement_place', 'goods_out_place', 'parcel_origin'];
const storage = getMetadataArgsStorage();
const statements: string[] = [];

const tableOf = (target: unknown): string | undefined => {
  const registered = Reflect.getMetadata('entities', InventoryPlugin) as EntityClass[];
  if (!registered.some((entity) => entity === target)) return undefined;
  return TABLES.find((name) => name === storage.tables.find((table) => table.target === target)?.name);
};

beforeAll(async () => {
  const runner = { query: (sql: string) => Promise.resolve(statements.push(sql)) } as unknown as QueryRunner;
  await new GoodsPlaces1799610000000().up(runner);
});

describe('the goods places migration', () => {
  it('makes every check of the entities as they write it', () => {
    const checks = storage.checks.flatMap(({ target, name, expression }) => {
      const table = tableOf(target);
      return table === undefined ? [] : [{ table, sql: `CONSTRAINT "${String(name)}" CHECK (${expression})` }];
    });

    expect(checks).toHaveLength(4);
    for (const { table, sql } of checks) {
      expect(statements.find((statement) => statement.startsWith(`CREATE TABLE "${table}"`))).toContain(sql);
    }
  });

  it('makes every named index of the entities', () => {
    const indexes = storage.indices.flatMap(({ target, name, columns, unique }) => {
      const table = tableOf(target);
      if (table === undefined || !Array.isArray(columns)) return [];
      const kind = unique === true ? 'UNIQUE INDEX' : 'INDEX';
      return [`CREATE ${kind} "${String(name)}" ON "${table}" (${columns.map((column) => `"${column}"`).join(', ')})`];
    });

    expect(indexes).toHaveLength(6);
    expect(statements).toEqual(expect.arrayContaining(indexes));
  });

  it('locks the journal last, as a consumer that follows an order does', () => {
    const touchesJournal = statements.map((statement) => statement.includes('"inventory_movement"'));

    expect(touchesJournal.indexOf(true)).toBe(statements.length - 2);
  });

  it('makes the rule the plugin exports, that the places of a movement add up to its units', () => {
    expect(statements).toEqual(expect.arrayContaining([...MOVEMENT_PLACES_ADD_UP_SQL]));
  });
});
