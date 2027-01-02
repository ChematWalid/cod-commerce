import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

const REASONS_BEFORE = `'received', 'correction', 'stock_count', 'damaged', 'theft_or_loss', 'promotion_or_gift', 'order_dispatched', 'dispatch_cancelled', 'return_restocked', 'return_damaged', 'return_missing', 'return_reversed', 'price_change', 'parcel_lost', 'parcel_lost_reversed', 'missing_found', 'missing_damaged', 'missing_written_off', 'transfer', 'found_after_count', 'never_sent_after_count'`;
const REASONS_NOW = `'received', 'correction', 'stock_count', 'damaged', 'theft_or_loss', 'promotion_or_gift', 'order_dispatched', 'dispatch_cancelled', 'return_restocked', 'return_damaged', 'return_missing', 'return_reversed', 'price_change', 'parcel_lost', 'parcel_lost_reversed', 'missing_found', 'missing_damaged', 'missing_written_off', 'transfer', 'entry_corrected', 'found_after_count', 'never_sent_after_count'`;

export class StockEntryCorrections1800500000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "inventory_movement" ADD "shelfCounts" integer, ADD "correctsMovementId" bigint, ADD "correctedUnits" integer`,
    );
    await this.allow(queryRunner, REASONS_NOW);
    await queryRunner.query(
      `ALTER TABLE "inventory_movement" ADD CONSTRAINT "CHK_inventory_movement_corrects" CHECK (num_nonnulls("correctsMovementId", "correctedUnits") = CASE WHEN "reason" = 'entry_corrected' THEN 2 ELSE 0 END AND "correctedUnits" <> 0 AND "quantity" IN (0, abs("correctedUnits"))) NOT VALID`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'StockEntryCorrections1800500000000',
      lost: 'which stock entries were corrected, and what correcting one needs',
      when: [`"inventory_movement" WHERE "reason" = 'entry_corrected' OR "shelfCounts" IS NOT NULL`],
    });
    await queryRunner.query(`ALTER TABLE "inventory_movement" DROP CONSTRAINT "CHK_inventory_movement_corrects"`);
    await this.allow(queryRunner, REASONS_BEFORE);
    await queryRunner.query(
      `ALTER TABLE "inventory_movement" DROP COLUMN "correctedUnits", DROP COLUMN "correctsMovementId", DROP COLUMN "shelfCounts"`,
    );
  }

  private async allow(queryRunner: QueryRunner, reasons: string): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "inventory_movement" DROP CONSTRAINT "CHK_inventory_movement_reason", ADD CONSTRAINT "CHK_inventory_movement_reason" CHECK ("reason" IN (${reasons})) NOT VALID`,
    );
  }
}
