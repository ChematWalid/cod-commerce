import type { QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { UnitsFoundAfterCount1800100000000 } from '../../src/migrations/1800100000000-units-found-after-count';
import { UnitsFoundAfterCountChecked1800100000001 } from '../../src/migrations/1800100000001-units-found-after-count-checked';

const REASONS_THEN = [
  ...['received', 'correction', 'stock_count', 'damaged', 'theft_or_loss', 'promotion_or_gift'],
  ...['order_dispatched', 'dispatch_cancelled', 'return_restocked', 'return_damaged', 'return_missing'],
  ...['return_reversed', 'price_change', 'parcel_lost', 'parcel_lost_reversed'],
  ...['missing_found', 'missing_damaged', 'missing_written_off', 'transfer', 'found_after_count'],
];

describe('the migrations of units found after a count', () => {
  it('allow the reasons there were then, and ask the old rows', async () => {
    const statements: string[] = [];
    const runner = { query: (sql: string) => Promise.resolve(statements.push(sql)) } as unknown as QueryRunner;

    await new UnitsFoundAfterCount1800100000000().up(runner);
    await new UnitsFoundAfterCountChecked1800100000001().up(runner);

    const list = REASONS_THEN.map((reason) => `'${reason}'`).join(', ');
    expect(statements).toEqual([
      'ALTER TABLE "parcel_origin" ADD "outs" jsonb',
      expect.stringContaining(`CHECK ("reason" IN (${list})) NOT VALID`),
      'ALTER TABLE "inventory_movement" VALIDATE CONSTRAINT "CHK_inventory_movement_reason"',
    ]);
  });
});
