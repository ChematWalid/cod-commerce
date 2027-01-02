import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

const REASONS_BEFORE = `'received', 'correction', 'stock_count', 'damaged', 'theft_or_loss', 'promotion_or_gift', 'order_dispatched', 'dispatch_cancelled', 'return_restocked', 'return_damaged', 'return_missing', 'price_change', 'parcel_lost', 'parcel_lost_reversed', 'missing_found', 'missing_damaged', 'missing_written_off'`;

const COUNTERS = [
  ['inventory_item', 'shelfCounts'],
  ['inventory_item', 'damagedCounts'],
  ['inventory_item', 'mendedSinceCount'],
  ['goods_back', 'shelfCounts'],
  ['goods_back', 'damagedCounts'],
  ['goods_move', 'shelfCounts'],
] as const;

export class LostGoods1799400000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "goods_out" ADD "journalledLostFromShelf" integer NOT NULL DEFAULT 0`);
    await queryRunner.query(`ALTER TABLE "goods_out" DROP CONSTRAINT "CHK_goods_out_lost"`);
    await queryRunner.query(
      `ALTER TABLE "goods_out" ADD CONSTRAINT "CHK_goods_out_lost" CHECK ("journalledLost" >= 0 AND "journalledLostFromShelf" >= 0)`,
    );
    await queryRunner.query(`ALTER TABLE "goods_out" ADD "lostEndId" bigint`);
    await queryRunner.query(`ALTER TABLE "cod_order" ADD "goodsSettledAt" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(
      `UPDATE "cod_order" o SET "goodsSettledAt" = now() WHERE (o."status" = 'Returned' OR o."returnedAt" IS NOT NULL OR o."lostAt" IS NOT NULL) AND NOT EXISTS (SELECT 1 FROM "goods_move" move WHERE move."businessId" = o."businessId" AND move."codOrderId" = o."id")`,
    );
    await queryRunner.query(`ALTER TABLE "goods_back" ADD "reversedAt" TIMESTAMP WITH TIME ZONE`);
    for (const [table, column] of COUNTERS) {
      await queryRunner.query(`ALTER TABLE "${table}" ADD "${column}" integer NOT NULL DEFAULT 0`);
    }
    await queryRunner.query(`ALTER TABLE "inventory_movement" ADD "endId" bigint`);
    await this.allow(queryRunner, `${REASONS_BEFORE}, 'return_reversed'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'LostGoods1799400000000',
      lost: 'how often goods were counted and mended, which goods were lost with a parcel and which returns were reversed',
      when: [
        '"inventory_item" WHERE greatest("shelfCounts", "damagedCounts", "mendedSinceCount") > 0',
        '"goods_out" WHERE "lostEndId" IS NOT NULL OR "journalledLostFromShelf" > 0',
        '"goods_back" WHERE "reversedAt" IS NOT NULL',
        '"inventory_movement" WHERE "endId" IS NOT NULL',
      ],
    });
    await this.allow(queryRunner, REASONS_BEFORE);
    await queryRunner.query(`ALTER TABLE "inventory_movement" DROP COLUMN "endId"`);
    for (const [table, column] of COUNTERS) {
      await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN "${column}"`);
    }
    await queryRunner.query(`ALTER TABLE "goods_back" DROP COLUMN "reversedAt"`);
    await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "goodsSettledAt"`);
    await queryRunner.query(`ALTER TABLE "goods_out" DROP COLUMN "lostEndId"`);
    await queryRunner.query(`ALTER TABLE "goods_out" DROP CONSTRAINT "CHK_goods_out_lost"`);
    await queryRunner.query(
      `ALTER TABLE "goods_out" ADD CONSTRAINT "CHK_goods_out_lost" CHECK ("journalledLost" >= 0)`,
    );
    await queryRunner.query(`ALTER TABLE "goods_out" DROP COLUMN "journalledLostFromShelf"`);
  }

  private async allow(queryRunner: QueryRunner, reasons: string): Promise<void> {
    await queryRunner.query(`ALTER TABLE "inventory_movement" DROP CONSTRAINT "CHK_inventory_movement_reason"`);
    await queryRunner.query(
      `ALTER TABLE "inventory_movement" ADD CONSTRAINT "CHK_inventory_movement_reason" CHECK ("reason" IN (${reasons}))`,
    );
  }
}
