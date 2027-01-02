import { INVENTORY_MOVEMENT_SCHEMA, InventoryPlugin } from '@cod/plugin-inventory';
import { getMetadataArgsStorage, type MigrationInterface, type QueryRunner } from 'typeorm';
import { beforeAll, describe, expect, it } from 'vitest';
import { PackagingUses1800000000001 } from '../../src/migrations/1800000000001-packaging-uses';
import { Packaging1800000000000 } from '../../src/migrations/1800000000000-packaging';

type EntityClass = abstract new (...args: never[]) => object;

const MIGRATIONS: readonly MigrationInterface[] = [new Packaging1800000000000(), new PackagingUses1800000000001()];
const TABLES = ['packaging', 'packaging_product', 'packaging_use'];
const CHECKS = 7;
const INDEXES = 5;
const storage = getMetadataArgsStorage();
const statements: string[] = [];

const tableOf = (target: unknown): string | undefined => {
  const registered = Reflect.getMetadata('entities', InventoryPlugin) as EntityClass[];
  if (!registered.some((entity) => entity === target)) return undefined;
  return TABLES.find((name) => name === storage.tables.find((table) => table.target === target)?.name);
};
const inOneLine = (sql: string): string => sql.replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')');

beforeAll(async () => {
  const runner = { query: (sql: string) => Promise.resolve(statements.push(sql)) } as unknown as QueryRunner;
  for (const migration of MIGRATIONS) await migration.up(runner);
});

describe('the packaging migrations', () => {
  it('make every check of the entities as they write it', () => {
    const checks = storage.checks.flatMap(({ target, name, expression }) => {
      const table = tableOf(target);
      return table === undefined ? [] : [{ table, sql: `CONSTRAINT "${String(name)}" CHECK (${expression})` }];
    });

    expect(checks).toHaveLength(CHECKS);
    for (const { table, sql } of checks) {
      expect(statements.find((statement) => statement.startsWith(`CREATE TABLE "${table}"`))).toContain(sql);
    }
  });

  it('make every named index of the entities', () => {
    const indexes = storage.indices.flatMap(({ target, name, columns, unique }) => {
      const table = tableOf(target);
      if (table === undefined || !Array.isArray(columns)) return [];
      const kind = unique === true ? 'UNIQUE INDEX' : 'INDEX';
      return [`CREATE ${kind} "${String(name)}" ON "${table}" (${columns.map((column) => `"${column}"`).join(', ')})`];
    });

    expect(indexes).toHaveLength(INDEXES);
    expect(statements).toEqual(expect.arrayContaining(indexes));
  });

  it('let a stock movement be of a variant or of a packaging, as the journal of a new database does', () => {
    const check = /CONSTRAINT "CHK_inventory_movement_item" CHECK \(.+? END\)/;
    const migrated = statements.find((statement) => statement.startsWith('ALTER TABLE "inventory_movement"'));

    expect(check.exec(inOneLine(INVENTORY_MOVEMENT_SCHEMA.createSql))?.[0]).toBe(check.exec(migrated ?? '')?.[0]);
    expect(migrated).toMatch(check);
  });
});
