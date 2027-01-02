import type { MigrationInterface, QueryRunner } from 'typeorm';
import { createPartitionedIndex } from './shared/partitioned-index.ts';

const INDEX = 'IDX_wallet_transaction_stock_purchase';

export class StockPurchaseIdIndex1800500000002 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await createPartitionedIndex(queryRunner, {
      table: 'wallet_transaction',
      index: INDEX,
      columns: `("businessId", "id") INCLUDE ("occurredAt") WHERE "type" = 'stock-purchase'`,
      partSuffix: 'stock_purchase',
    });
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "${INDEX}"`);
  }
}
