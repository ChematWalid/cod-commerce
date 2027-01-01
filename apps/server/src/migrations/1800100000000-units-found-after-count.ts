import type { MigrationInterface, QueryRunner } from 'typeorm';

const REASONS_BEFORE = `'received', 'correction', 'stock_count', 'damaged', 'theft_or_loss', 'promotion_or_gift', 'order_dispatched', 'dispatch_cancelled', 'return_restocked', 'return_damaged', 'return_missing', 'return_reversed', 'price_change', 'parcel_lost', 'parcel_lost_reversed', 'missing_found', 'missing_damaged', 'missing_written_off', 'transfer'`;

export class UnitsFoundAfterCount1800100000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "goods_move" ADD "retakenCounts" integer`);
    await this.allow(queryRunner, `${REASONS_BEFORE}, 'found_after_count'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await this.allow(queryRunner, REASONS_BEFORE);
    await queryRunner.query(`ALTER TABLE "goods_move" DROP COLUMN "retakenCounts"`);
  }

  private async allow(queryRunner: QueryRunner, reasons: string): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "inventory_movement" DROP CONSTRAINT "CHK_inventory_movement_reason", ADD CONSTRAINT "CHK_inventory_movement_reason" CHECK ("reason" IN (${reasons})) NOT VALID`,
    );
  }
}
