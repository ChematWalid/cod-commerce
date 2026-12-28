import { ONE_STOCK_LOCATION_SQL } from '@cod/shared';
import type { MigrationInterface, QueryRunner } from 'typeorm';

export class OneStockLocation1799000000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(ONE_STOCK_LOCATION_SQL);
    await this.blockNewVariantsUntilCommit(queryRunner);
    await this.putEveryStoreOnTheLocation(queryRunner);
    await this.giveEveryStoreVariantALevel(queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "stock_location_only_one"`);
  }

  private async blockNewVariantsUntilCommit(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`LOCK TABLE "product_variant_channels_channel" IN SHARE ROW EXCLUSIVE MODE`);
  }

  private async putEveryStoreOnTheLocation(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `INSERT INTO "stock_location_channels_channel" ("stockLocationId", "channelId")
       SELECT location."id", channel."id"
       FROM "store" JOIN "channel" ON channel."id" = store."channelId" CROSS JOIN "stock_location" location
       ON CONFLICT DO NOTHING`,
    );
  }

  private async giveEveryStoreVariantALevel(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `INSERT INTO "stock_level" ("productVariantId", "stockLocationId", "stockOnHand", "stockAllocated")
       SELECT DISTINCT member."productVariantId", location."id", 0, 0
       FROM "store" JOIN "product_variant_channels_channel" member ON member."channelId" = store."channelId"
       CROSS JOIN "stock_location" location
       ON CONFLICT DO NOTHING`,
    );
  }
}
