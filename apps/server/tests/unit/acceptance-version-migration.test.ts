import { OrderIntakePlugin } from '@cod/plugin-order-intake';
import { getMetadataArgsStorage, type QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { AcceptanceVersionCheck1799700000003 } from '../../src/migrations/1799700000003-acceptance-version-check';

const NAME = 'CHK_cod_order_acceptance_version';

describe('the check of the version of an acceptance', () => {
  it('fills the version first, then holds new rows, then checks the old ones and builds the index, and can run again', async () => {
    const statements: string[] = [];
    const query = (sql: string) => Promise.resolve(statements.push(sql));
    const entities = Reflect.getMetadata('entities', OrderIntakePlugin) as unknown[];
    const expression = getMetadataArgsStorage().checks.find(
      ({ target, name }) => entities.includes(target) && name === NAME,
    )?.expression;

    await new AcceptanceVersionCheck1799700000003().up({ query } as unknown as QueryRunner);

    expect(new AcceptanceVersionCheck1799700000003().transaction).toBe(false);
    expect(statements).toEqual([
      expect.stringContaining('SET "acceptanceVersion" = "acceptanceId" WHERE "acceptanceId" IS NOT NULL'),
      `ALTER TABLE "cod_order" DROP CONSTRAINT IF EXISTS "${NAME}"`,
      `ALTER TABLE "cod_order" ADD CONSTRAINT "${NAME}" CHECK (${String(expression)}) NOT VALID`,
      `ALTER TABLE "cod_order" VALIDATE CONSTRAINT "${NAME}"`,
      'DROP INDEX CONCURRENTLY IF EXISTS "return_record_item_return"',
      'CREATE INDEX CONCURRENTLY "return_record_item_return" ON "return_record_item" ("businessId", "returnId")',
    ]);
  });
});
