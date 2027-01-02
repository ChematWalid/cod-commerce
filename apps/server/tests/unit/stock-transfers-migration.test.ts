import type { QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { StockTransfers1799620000000 } from '../../src/migrations/1799620000000-stock-transfers';

const onOneLine = (sql: string): string => sql.replaceAll(/\s+/g, ' ').replaceAll('( ', '(').replaceAll(' )', ')');

const REASONS_THEN = [
  ...['received', 'correction', 'stock_count', 'damaged', 'theft_or_loss', 'promotion_or_gift'],
  ...['order_dispatched', 'dispatch_cancelled', 'return_restocked', 'return_damaged', 'return_missing'],
  ...['return_reversed', 'price_change', 'parcel_lost', 'parcel_lost_reversed'],
  ...['missing_found', 'missing_damaged', 'missing_written_off', 'transfer'],
];

const TRANSFER_THEN = `("reason" = 'transfer') = ("transferId" IS NOT NULL) AND ("reason" <> 'transfer' OR "locationId" IS NOT NULL)`;

describe('the stock transfers migration', () => {
  it('allows the reasons there were then, and asks a transfer for its pair and its location', async () => {
    const statements: string[] = [];
    const runner = { query: (sql: string) => Promise.resolve(statements.push(sql)) } as unknown as QueryRunner;

    await new StockTransfers1799620000000().up(runner);

    const checks = statements.flatMap((statement) => /ADD (CONSTRAINT .*)$/.exec(statement)?.[1] ?? []);
    const [reasons, transfer] = checks.map(onOneLine);
    const list = REASONS_THEN.map((reason) => `'${reason}'`).join(', ');
    expect(checks).toHaveLength(2);
    expect(reasons).toBe(`CONSTRAINT "CHK_inventory_movement_reason" CHECK ("reason" IN (${list}))`);
    expect(transfer).toBe(`CONSTRAINT "CHK_inventory_movement_transfer" CHECK (${TRANSFER_THEN})`);
  });
});
