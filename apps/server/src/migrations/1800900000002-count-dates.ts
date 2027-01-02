import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

const COUNTED = `movement.bucket = 'shelf' AND movement.reason IN ('stock_count', 'correction')`;
const OF_ITEM = `movement."businessId" = counted."businessId" AND movement."storeId" = counted."storeId"
      AND movement."variantId" = counted."variantId"`;

const WHOLE_COUNTS_SQL = `
  UPDATE "inventory_item" counted SET "lastWholeCountAt" = COALESCE(
    (SELECT max(movement."recordedAt") FROM "inventory_movement" movement WHERE ${OF_ITEM} AND ${COUNTED}),
    (SELECT min(movement."recordedAt") FROM "inventory_movement" movement WHERE ${OF_ITEM}),
    counted."lastWholeCountAt")`;

const COUNTS_OF_ONE_LOCATION_SQL = `
  UPDATE "shelf_count" counted SET "lastCountAt" = COALESCE(
    (SELECT max(movement."recordedAt") FROM "inventory_movement" movement
      WHERE ${OF_ITEM} AND movement."locationId" = counted."locationId" AND ${COUNTED}),
    counted."lastCountAt")
  WHERE counted."lastCount" > 0`;

export class CountDates1800900000002 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "inventory_item" ADD "lastWholeCountAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`,
    );
    await queryRunner.query(
      `ALTER TABLE "shelf_count" ADD "lastCountAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`,
    );
    await queryRunner.query(WHOLE_COUNTS_SQL);
    await queryRunner.query(COUNTS_OF_ONE_LOCATION_SQL);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'CountDates1800900000002',
      lost: 'the days products were last counted',
      when: ['"inventory_item" WHERE "lastWholeCount" > 0', '"shelf_count" WHERE "lastCount" > 0'],
    });
    await queryRunner.query(`ALTER TABLE "shelf_count" DROP COLUMN "lastCountAt"`);
    await queryRunner.query(`ALTER TABLE "inventory_item" DROP COLUMN "lastWholeCountAt"`);
  }
}
