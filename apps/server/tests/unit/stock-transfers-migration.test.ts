import { INVENTORY_MOVEMENT_SCHEMA } from '@cod/plugin-inventory';
import type { QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { StockTransfers1799620000000 } from '../../src/migrations/1799620000000-stock-transfers';

const onOneLine = (sql: string): string => sql.replaceAll(/\s+/g, ' ').replaceAll('( ', '(').replaceAll(' )', ')');

describe('the stock transfers migration', () => {
  it('makes the checks the journal is created with, as they are written there', async () => {
    const statements: string[] = [];
    const runner = { query: (sql: string) => Promise.resolve(statements.push(sql)) } as unknown as QueryRunner;

    await new StockTransfers1799620000000().up(runner);

    const created = onOneLine(INVENTORY_MOVEMENT_SCHEMA.createSql);
    const checks = statements.flatMap((statement) => /ADD (CONSTRAINT .*)$/.exec(statement)?.[1] ?? []);
    expect(checks).toHaveLength(2);
    for (const check of checks) expect(created).toContain(onOneLine(check));
  });
});
