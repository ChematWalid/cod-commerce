import type { MigrationInterface, QueryRunner } from 'typeorm';
import { createPartitionedIndex } from './shared/partitioned-index.ts';

const INDEX = 'IDX_inventory_movement_reason_time';

export class MovementReasonIndex1799450000000 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await createPartitionedIndex(queryRunner, {
      table: 'inventory_movement',
      index: INDEX,
      columns: '("businessId", "storeId", "reason", "recordedAt")',
      partSuffix: 'reason_time',
    });
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "${INDEX}"`);
  }
}
