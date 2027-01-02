import type { QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { NeverSentAfterCount1800200000000 } from '../../src/migrations/1800200000000-never-sent-after-count';
import { NeverSentAfterCountChecked1800200000001 } from '../../src/migrations/1800200000001-never-sent-after-count-checked';

const REASONS_THEN = [
  ...['received', 'correction', 'stock_count', 'damaged', 'theft_or_loss', 'promotion_or_gift'],
  ...['order_dispatched', 'dispatch_cancelled', 'return_restocked', 'return_damaged', 'return_missing'],
  ...['return_reversed', 'price_change', 'parcel_lost', 'parcel_lost_reversed'],
  ...['missing_found', 'missing_damaged', 'missing_written_off', 'transfer', 'found_after_count'],
  'never_sent_after_count',
];

describe('the migrations of units that were never sent and counted', () => {
  it('allow the reasons there were then, and ask the old rows', async () => {
    const statements: string[] = [];
    const runner = { query: (sql: string) => Promise.resolve(statements.push(sql)) } as unknown as QueryRunner;

    await new NeverSentAfterCount1800200000000().up(runner);
    await new NeverSentAfterCountChecked1800200000001().up(runner);

    const list = REASONS_THEN.map((reason) => `'${reason}'`).join(', ');
    expect(statements).toEqual([
      'ALTER TABLE "inventory_item" ADD "restartedAt" integer NOT NULL DEFAULT 0',
      expect.stringContaining(`CHECK ("reason" IN (${list})) NOT VALID`),
      'ALTER TABLE "inventory_movement" VALIDATE CONSTRAINT "CHK_inventory_movement_reason"',
    ]);
  });
});
