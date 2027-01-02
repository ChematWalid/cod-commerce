import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

const REASONS_BEFORE = `'received', 'correction', 'stock_count', 'damaged', 'theft_or_loss', 'promotion_or_gift', 'order_dispatched', 'dispatch_cancelled', 'return_restocked', 'return_damaged', 'return_missing', 'return_reversed', 'price_change', 'parcel_lost', 'parcel_lost_reversed', 'missing_found', 'missing_damaged', 'missing_written_off', 'transfer', 'found_after_count'`;

export class NeverSentAfterCount1800200000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "inventory_item" ADD "restartedAt" integer NOT NULL DEFAULT 0`);
    await this.allow(queryRunner, `${REASONS_BEFORE}, 'never_sent_after_count'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'NeverSentAfterCount1800200000000',
      lost: 'which products were started again and at which count',
      when: ['"inventory_item" WHERE "restartedAt" > 0'],
    });
    await this.allow(queryRunner, REASONS_BEFORE);
    await queryRunner.query(`ALTER TABLE "inventory_item" DROP COLUMN "restartedAt"`);
  }

  private async allow(queryRunner: QueryRunner, reasons: string): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "inventory_movement" DROP CONSTRAINT "CHK_inventory_movement_reason", ADD CONSTRAINT "CHK_inventory_movement_reason" CHECK ("reason" IN (${reasons})) NOT VALID`,
    );
  }
}
