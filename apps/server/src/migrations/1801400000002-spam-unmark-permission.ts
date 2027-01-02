import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

const ONLY_ONE_OF_THE_TWO_KEYS = `"business_role" WHERE "builtInKey" IS NULL
        AND ('orders.edit' = ANY("permissions")) <> ('orders.spam.unmark' = ANY("permissions"))`;

export class SpamUnmarkPermission1801400000002 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "business_role" SET "permissions" = array_append("permissions", 'orders.spam.unmark')
       WHERE "builtInKey" IS NULL AND 'orders.edit' = ANY("permissions") AND NOT 'orders.spam.unmark' = ANY("permissions")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'SpamUnmarkPermission1801400000002',
      lost: 'which custom roles were given or refused the key for the spam mark of an order',
      when: [ONLY_ONE_OF_THE_TWO_KEYS],
    });
    await queryRunner.query(
      `UPDATE "business_role" SET "permissions" = array_remove("permissions", 'orders.spam.unmark')
       WHERE "builtInKey" IS NULL AND 'orders.spam.unmark' = ANY("permissions")`,
    );
  }
}
