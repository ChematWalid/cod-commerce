import '@cod/plugin-carriers';
import { getMetadataArgsStorage, type QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { ParcelHandled1800600000000 } from '../../src/migrations/1800600000000-parcel-handled';
import { ParcelHandledChecked1800600000001 } from '../../src/migrations/1800600000001-parcel-handled-checked';

describe('the migrations of a parcel dealt with by hand', () => {
  it('add the check as the entity has it, then ask the old rows', async () => {
    const statements: string[] = [];
    const runner = { query: (sql: string) => Promise.resolve(statements.push(sql)) } as unknown as QueryRunner;
    const check = getMetadataArgsStorage().checks.find(({ name }) => name === 'CHK_parcel_handled')?.expression;

    await new ParcelHandled1800600000000().up(runner);
    await new ParcelHandledChecked1800600000001().up(runner);

    expect(statements).toEqual([
      `ALTER TABLE "parcel" ADD "handledAt" TIMESTAMP WITH TIME ZONE, ADD CONSTRAINT "CHK_parcel_handled" CHECK (${String(check)}) NOT VALID`,
      'ALTER TABLE "parcel" VALIDATE CONSTRAINT "CHK_parcel_handled"',
    ]);
  });
});
