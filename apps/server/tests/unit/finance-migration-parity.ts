import { FinancePlugin } from '@cod/plugin-finance';
import { getMetadataArgsStorage, type MigrationInterface, type QueryRunner } from 'typeorm';

type EntityClass = abstract new (...args: never[]) => object;

const storage = getMetadataArgsStorage();

export async function statementsOf(
  migration: MigrationInterface,
  direction: 'up' | 'down' = 'up',
): Promise<readonly string[]> {
  const statements: string[] = [];
  const runner = {
    query: (sql: string) => {
      statements.push(sql);
      return Promise.resolve([]);
    },
    hasColumn: () => Promise.resolve(true),
  } as unknown as QueryRunner;
  await migration[direction](runner);
  return statements;
}

export const withoutConcurrently = (statements: readonly string[]): readonly string[] =>
  statements.map((sql) => sql.replace('INDEX CONCURRENTLY', 'INDEX'));

const tableOf = (target: unknown, tables: readonly string[]): string | undefined => {
  const registered = Reflect.getMetadata('entities', FinancePlugin) as EntityClass[];
  const name = registered.some((entity) => entity === target)
    ? storage.tables.find((table) => table.target === target)?.name
    : undefined;
  return name !== undefined && tables.includes(name) ? name : undefined;
};

export const checksOf = (tables: readonly string[]): readonly { readonly table: string; readonly sql: string }[] =>
  storage.checks.flatMap(({ target, name, expression }) => {
    const table = tableOf(target, tables);
    return table === undefined ? [] : [{ table, sql: `CONSTRAINT "${String(name)}" CHECK (${expression})` }];
  });

export const indexesOf = (tables: readonly string[]): readonly string[] =>
  storage.indices.flatMap(({ target, name, columns, unique, where, synchronize }) => {
    const table = tableOf(target, tables);
    if (table === undefined || synchronize === false || !Array.isArray(columns)) return [];
    const kind = unique === true ? 'UNIQUE INDEX' : 'INDEX';
    const listed = columns.map((column) => `"${column}"`).join(', ');
    return [
      `CREATE ${kind} "${String(name)}" ON "${table}" (${listed})${where === undefined ? '' : ` WHERE ${where}`}`,
    ];
  });
