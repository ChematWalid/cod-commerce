import type { MigrationInterface, QueryRunner } from 'typeorm';
import { createPartitionedIndex } from './shared/partitioned-index.ts';

const INDEX = 'IDX_inventory_movement_location_time';

export class MovementLocationIndex1799810000000 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await createPartitionedIndex(queryRunner, {
      table: 'inventory_movement',
      index: INDEX,
      columns: '("businessId", "storeId", "locationId", "recordedAt")',
      partSuffix: 'location_time',
    });
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "${INDEX}"`);
  }
}
