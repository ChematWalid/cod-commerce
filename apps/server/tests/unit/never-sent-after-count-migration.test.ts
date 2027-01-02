import { INVENTORY_MOVEMENT_SCHEMA } from '@cod/plugin-inventory';
import type { QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { NeverSentAfterCount1800200000000 } from '../../src/migrations/1800200000000-never-sent-after-count';
import { NeverSentAfterCountChecked1800200000001 } from '../../src/migrations/1800200000001-never-sent-after-count-checked';

describe('the migrations of units that were never sent and counted', () => {
  it('make the reason check the journal is created with, then ask the old rows', async () => {
    const statements: string[] = [];
    const runner = { query: (sql: string) => Promise.resolve(statements.push(sql)) } as unknown as QueryRunner;

    await new NeverSentAfterCount1800200000000().up(runner);
    await new NeverSentAfterCountChecked1800200000001().up(runner);

    const check = /CONSTRAINT "CHK_inventory_movement_reason" CHECK \(.*\)/.exec(
      INVENTORY_MOVEMENT_SCHEMA.createSql,
    )?.[0];
    expect(check).toBeDefined();
    expect(statements).toEqual([
      'ALTER TABLE "inventory_item" ADD "restartedAt" integer NOT NULL DEFAULT 0',
      expect.stringContaining(`ADD ${String(check)} NOT VALID`),
      'ALTER TABLE "inventory_movement" VALIDATE CONSTRAINT "CHK_inventory_movement_reason"',
    ]);
  });
});
