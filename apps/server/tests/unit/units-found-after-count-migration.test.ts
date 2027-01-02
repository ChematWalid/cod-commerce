import { INVENTORY_MOVEMENT_SCHEMA } from '@cod/plugin-inventory';
import type { QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { UnitsFoundAfterCount1800100000000 } from '../../src/migrations/1800100000000-units-found-after-count';
import { UnitsFoundAfterCountChecked1800100000001 } from '../../src/migrations/1800100000001-units-found-after-count-checked';

describe('the migrations of units found after a count', () => {
  it('make the reason check the journal is created with, then ask the old rows', async () => {
    const statements: string[] = [];
    const runner = { query: (sql: string) => Promise.resolve(statements.push(sql)) } as unknown as QueryRunner;

    await new UnitsFoundAfterCount1800100000000().up(runner);
    await new UnitsFoundAfterCountChecked1800100000001().up(runner);

    const check = /CONSTRAINT "CHK_inventory_movement_reason" CHECK \(.*\)/.exec(
      INVENTORY_MOVEMENT_SCHEMA.createSql,
    )?.[0];
    expect(check).toBeDefined();
    expect(statements).toEqual([
      'ALTER TABLE "parcel_origin" ADD "outs" jsonb',
      expect.stringContaining(`ADD ${String(check)} NOT VALID`),
      'ALTER TABLE "inventory_movement" VALIDATE CONSTRAINT "CHK_inventory_movement_reason"',
    ]);
  });
});
