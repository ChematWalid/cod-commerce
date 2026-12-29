import { InventoryPlugin, MOVEMENT_PLACES_ADD_UP_SQL } from '@cod/plugin-inventory';
import { getMetadataArgsStorage, type QueryRunner } from 'typeorm';
import { beforeAll, describe, expect, it } from 'vitest';
import { GoodsPlaces1799610000000 } from '../../src/migrations/1799610000000-goods-places';
import { ReturnPlaces1799640000000 } from '../../src/migrations/1799640000000-return-places';
import { LostPlaces1799650000000 } from '../../src/migrations/1799650000000-lost-places';
import { CountsPerLocation1799660000000 } from '../../src/migrations/1799660000000-counts-per-location';

type EntityClass = abstract new (...args: never[]) => object;

const TABLES = ['movement_place', 'parcel_origin', 'goods_back_place', 'goods_lost_place', 'shelf_count'];
const storage = getMetadataArgsStorage();
const statements: string[] = [];
let statementsOfGoodsPlaces = 0;

const tableOf = (target: unknown): string | undefined => {
  const registered = Reflect.getMetadata('entities', InventoryPlugin) as EntityClass[];
  if (!registered.some((entity) => entity === target)) return undefined;
  return TABLES.find((name) => name === storage.tables.find((table) => table.target === target)?.name);
};

beforeAll(async () => {
  const runner = { query: (sql: string) => Promise.resolve(statements.push(sql)) } as unknown as QueryRunner;
  await new GoodsPlaces1799610000000().up(runner);
  statementsOfGoodsPlaces = statements.length;
  await new ReturnPlaces1799640000000().up(runner);
  await new LostPlaces1799650000000().up(runner);
  await new CountsPerLocation1799660000000().up(runner);
});

describe('the goods places migrations', () => {
  it('makes every check of the entities as they write it', () => {
    const checks = storage.checks.flatMap(({ target, name, expression }) => {
      const table = tableOf(target);
      return table === undefined ? [] : [{ table, sql: `CONSTRAINT "${String(name)}" CHECK (${expression})` }];
    });

    expect(checks).toHaveLength(9);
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

    expect(indexes).toHaveLength(9);
    expect(statements).toEqual(expect.arrayContaining(indexes));
  });

  it('locks the journal last, as a consumer that follows an order does', () => {
    const touchesJournal = statements.map((statement) => statement.includes('"inventory_movement"'));

    expect(touchesJournal.indexOf(true)).toBe(statementsOfGoodsPlaces - 2);
  });

  it('makes the rule the plugin exports, that the places of a movement add up to its units', () => {
    expect(statements).toEqual(expect.arrayContaining([...MOVEMENT_PLACES_ADD_UP_SQL]));
  });
});
