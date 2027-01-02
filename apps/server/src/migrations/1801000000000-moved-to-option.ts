import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

const REASONS_BEFORE = `'received', 'correction', 'stock_count', 'damaged', 'theft_or_loss', 'promotion_or_gift', 'order_dispatched', 'dispatch_cancelled', 'return_restocked', 'return_damaged', 'return_missing', 'return_reversed', 'price_change', 'parcel_lost', 'parcel_lost_reversed', 'missing_found', 'missing_damaged', 'missing_written_off', 'transfer', 'entry_corrected', 'found_after_count', 'never_sent_after_count'`;
const REASONS_NOW = `'received', 'correction', 'stock_count', 'damaged', 'theft_or_loss', 'promotion_or_gift', 'order_dispatched', 'dispatch_cancelled', 'return_restocked', 'return_damaged', 'return_missing', 'return_reversed', 'price_change', 'parcel_lost', 'parcel_lost_reversed', 'missing_found', 'missing_damaged', 'missing_written_off', 'transfer', 'moved_to_option', 'entry_corrected', 'found_after_count', 'never_sent_after_count'`;
const WITH_A_LOCATION = `AND ("reason" <> 'transfer' OR "locationId" IS NOT NULL)`;

export class MovedToOption1801000000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await this.check(queryRunner, 'reason', `"reason" IN (${REASONS_NOW})`);
    await this.check(
      queryRunner,
      'transfer',
      `("reason" IN ('transfer', 'moved_to_option')) = ("transferId" IS NOT NULL) ${WITH_A_LOCATION}`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'MovedToOption1801000000000',
      lost: 'moves between options',
      when: [`"inventory_movement" WHERE "reason" = 'moved_to_option'`],
    });
    await this.check(
      queryRunner,
      'transfer',
      `("reason" = 'transfer') = ("transferId" IS NOT NULL) ${WITH_A_LOCATION}`,
    );
    await this.check(queryRunner, 'reason', `"reason" IN (${REASONS_BEFORE})`);
  }

  private async check(queryRunner: QueryRunner, name: 'reason' | 'transfer', rule: string): Promise<void> {
    const constraint = `"CHK_inventory_movement_${name}"`;
    await queryRunner.query(
      `ALTER TABLE "inventory_movement" DROP CONSTRAINT ${constraint}, ADD CONSTRAINT ${constraint} CHECK (${rule}) NOT VALID`,
    );
  }
}
