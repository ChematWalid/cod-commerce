import type { MigrationInterface, QueryRunner } from 'typeorm';
import { createPartitionedIndex } from './shared/partitioned-index.ts';

const INDEX = 'IDX_inventory_movement_corrects';

export class StockEntryCorrectionsChecked1800500000001 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "inventory_movement" VALIDATE CONSTRAINT "CHK_inventory_movement_reason"`);
    await queryRunner.query(`ALTER TABLE "inventory_movement" VALIDATE CONSTRAINT "CHK_inventory_movement_corrects"`);
    await createPartitionedIndex(queryRunner, {
      table: 'inventory_movement',
      index: INDEX,
      columns: '("businessId", "storeId", "correctsMovementId") WHERE "correctsMovementId" IS NOT NULL',
      partSuffix: 'corrects',
    });
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "${INDEX}"`);
  }
}
