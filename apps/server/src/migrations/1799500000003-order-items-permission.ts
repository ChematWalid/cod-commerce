import type { MigrationInterface, QueryRunner } from 'typeorm';

export class OrderItemsPermission1799500000003 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "business_role" SET "permissions" = array_append("permissions", 'orders.items.edit')
       WHERE "builtInKey" IS NULL AND 'orders.edit' = ANY("permissions") AND NOT 'orders.items.edit' = ANY("permissions")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "business_role" SET "permissions" = array_remove("permissions", 'orders.items.edit')
       WHERE "builtInKey" IS NULL AND 'orders.items.edit' = ANY("permissions")`,
    );
  }
}
