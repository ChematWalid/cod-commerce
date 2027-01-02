import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

const ONLY_ONE_OF_THE_TWO_KEYS = `"business_role" WHERE "builtInKey" IS NULL
        AND ('orders.edit' = ANY("permissions")) <> ('orders.items.edit' = ANY("permissions"))`;

export class OrderItemsPermission1799500000003 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "business_role" SET "permissions" = array_append("permissions", 'orders.items.edit')
       WHERE "builtInKey" IS NULL AND 'orders.edit' = ANY("permissions") AND NOT 'orders.items.edit' = ANY("permissions")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'OrderItemsPermission1799500000003',
      lost: 'which custom roles were given or refused the key for the products of an order',
      when: [ONLY_ONE_OF_THE_TWO_KEYS],
    });
    await queryRunner.query(
      `UPDATE "business_role" SET "permissions" = array_remove("permissions", 'orders.items.edit')
       WHERE "builtInKey" IS NULL AND 'orders.items.edit' = ANY("permissions")`,
    );
  }
}
