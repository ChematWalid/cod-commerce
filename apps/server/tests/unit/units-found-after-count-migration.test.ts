import { STOCK_REASONS } from '@cod/shared';
import type { QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { UnitsFoundAfterCount1800100000000 } from '../../src/migrations/1800100000000-units-found-after-count';
import { UnitsFoundAfterCountChecked1800100000001 } from '../../src/migrations/1800100000001-units-found-after-count-checked';

describe('the migrations of units found after a count', () => {
  it('allow every reason there is, then ask the old rows', async () => {
    const statements: string[] = [];
    const runner = { query: (sql: string) => Promise.resolve(statements.push(sql)) } as unknown as QueryRunner;

    await new UnitsFoundAfterCount1800100000000().up(runner);
    await new UnitsFoundAfterCountChecked1800100000001().up(runner);

    const reasons = STOCK_REASONS.map((reason) => `'${reason}'`).join(', ');
    expect(statements).toEqual([
      'ALTER TABLE "goods_move" ADD "retakenCounts" integer',
      expect.stringContaining(`CHECK ("reason" IN (${reasons})) NOT VALID`),
      'ALTER TABLE "inventory_movement" VALIDATE CONSTRAINT "CHK_inventory_movement_reason"',
    ]);
  });
});
