import { INVENTORY_MOVEMENT_SCHEMA } from '@cod/plugin-inventory';
import type { QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { MovedToOption1801000000000 } from '../../src/migrations/1801000000000-moved-to-option';
import { MovedToOptionChecked1801000000001 } from '../../src/migrations/1801000000001-moved-to-option-checked';

const onOneLine = (sql: string): string => sql.replaceAll(/\s+/g, ' ').replaceAll('( ', '(').replaceAll(' )', ')');
const CREATED = onOneLine(INVENTORY_MOVEMENT_SCHEMA.createSql);

function runnerThatListens() {
  const statements: string[] = [];
  const query = (sql: string) => Promise.resolve(statements.push(sql));
  return { statements, runner: { query } as unknown as QueryRunner };
}

describe('the migrations of units moved to another option', () => {
  it('set the checks the journal is created with, and read the old rows apart', async () => {
    const { statements, runner } = runnerThatListens();

    await new MovedToOption1801000000000().up(runner);
    const added = statements.map((statement) => /ADD (CONSTRAINT .*) NOT VALID$/.exec(statement)?.[1]);
    await new MovedToOptionChecked1801000000001().up(runner);

    expect(added).toHaveLength(2);
    for (const check of added) expect(CREATED).toContain(check);
    expect(statements.slice(2)).toEqual([
      'ALTER TABLE "inventory_movement" VALIDATE CONSTRAINT "CHK_inventory_movement_reason"',
      'ALTER TABLE "inventory_movement" VALIDATE CONSTRAINT "CHK_inventory_movement_transfer"',
    ]);
  });

  it('go back to the checks there were before, once no such move would be lost', async () => {
    const { statements, runner } = runnerThatListens();

    await new MovedToOption1801000000000().down(runner);

    const [refusal, ...checks] = statements;
    expect(refusal).toContain('Cannot revert MovedToOption1801000000000');
    expect(checks).toHaveLength(2);
    expect(checks.join()).not.toContain('moved_to_option');
  });
});
