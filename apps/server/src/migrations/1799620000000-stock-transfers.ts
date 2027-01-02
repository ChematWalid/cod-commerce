import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

const REASONS_BEFORE = `'received', 'correction', 'stock_count', 'damaged', 'theft_or_loss', 'promotion_or_gift', 'order_dispatched', 'dispatch_cancelled', 'return_restocked', 'return_damaged', 'return_missing', 'return_reversed', 'price_change', 'parcel_lost', 'parcel_lost_reversed', 'missing_found', 'missing_damaged', 'missing_written_off'`;

export class StockTransfers1799620000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "inventory_movement" ADD "transferId" bigint`);
    await this.allow(queryRunner, `${REASONS_BEFORE}, 'transfer'`);
    await queryRunner.query(
      `ALTER TABLE "inventory_movement" ADD CONSTRAINT "CHK_inventory_movement_transfer" CHECK (("reason" = 'transfer') = ("transferId" IS NOT NULL) AND ("reason" <> 'transfer' OR "locationId" IS NOT NULL))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'StockTransfers1799620000000',
      lost: 'which stock entries moved units between locations',
      when: ['"inventory_movement" WHERE "transferId" IS NOT NULL'],
    });
    await this.allow(queryRunner, REASONS_BEFORE);
    await queryRunner.query(`ALTER TABLE "inventory_movement" DROP CONSTRAINT "CHK_inventory_movement_transfer"`);
    await queryRunner.query(`ALTER TABLE "inventory_movement" DROP COLUMN "transferId"`);
  }

  private async allow(queryRunner: QueryRunner, reasons: string): Promise<void> {
    await queryRunner.query(`ALTER TABLE "inventory_movement" DROP CONSTRAINT "CHK_inventory_movement_reason"`);
    await queryRunner.query(
      `ALTER TABLE "inventory_movement" ADD CONSTRAINT "CHK_inventory_movement_reason" CHECK ("reason" IN (${reasons}))`,
    );
  }
}
