import { CARRIER_CHARGE_GUARDS_SQL, FinancePlugin } from '@cod/plugin-finance';
import { getMetadataArgsStorage, type QueryRunner } from 'typeorm';
import { beforeAll, describe, expect, it } from 'vitest';
import { CarrierCharges1799300000000 } from '../../src/migrations/1799300000000-carrier-charges';

type EntityClass = abstract new (...args: never[]) => object;

const TABLES = ['carrier_charge_entry', 'finance_settings'];
const storage = getMetadataArgsStorage();
const statements: string[] = [];

const tableOf = (target: unknown): string | undefined => {
  const registered = Reflect.getMetadata('entities', FinancePlugin) as EntityClass[];
  const name = registered.some((entity) => entity === target)
    ? storage.tables.find((table) => table.target === target)?.name
    : undefined;
  return name !== undefined && TABLES.includes(name) ? name : undefined;
};

beforeAll(async () => {
  const runner = { query: (sql: string) => Promise.resolve(statements.push(sql)) } as unknown as QueryRunner;
  await new CarrierCharges1799300000000().up(runner);
});

describe('the carrier charges migration', () => {
  it('makes the index and the append-only trigger the plugin exports, and nothing else like them', () => {
    const guards = statements.filter((sql) => /INCLUDE|append_only/.test(sql));

    expect(guards).toEqual([...CARRIER_CHARGE_GUARDS_SQL]);
  });

  it('makes every check of the entities as they write it', () => {
    const checks = storage.checks.flatMap(({ target, name, expression }) => {
      const table = tableOf(target);
      return table === undefined ? [] : [{ table, sql: `CONSTRAINT "${String(name)}" CHECK (${expression})` }];
    });

    expect(checks).toHaveLength(5);
    for (const { table, sql } of checks) {
      expect(statements.find((statement) => statement.startsWith(`CREATE TABLE "${table}"`))).toContain(sql);
    }
  });

  it('makes every named index of the entities, with its condition', () => {
    const indexes = storage.indices.flatMap(({ target, name, columns, unique, where, synchronize }) => {
      const table = tableOf(target);
      if (table === undefined || synchronize === false || !Array.isArray(columns)) return [];
      const kind = unique === true ? 'UNIQUE INDEX' : 'INDEX';
      const listed = columns.map((column) => `"${column}"`).join(', ');
      return [
        `CREATE ${kind} "${String(name)}" ON "${table}" (${listed})${where === undefined ? '' : ` WHERE ${where}`}`,
      ];
    });

    expect(indexes).toHaveLength(5);
    expect(statements).toEqual(expect.arrayContaining(indexes));
  });
});
