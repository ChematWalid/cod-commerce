import type { MigrationInterface, QueryRunner } from 'typeorm';

const IN_OPTION_WITHOUT_CARRIER = `EXISTS (
  SELECT 1 FROM "delivery_fee_group" "option"
  WHERE "option"."id" = "town"."groupId"
    AND "option"."businessId" = "town"."businessId"
    AND "option"."storeId" = "town"."storeId"
    AND "option"."carrierId" IS NULL
)`;

export class TownPricesOfFormerCarriers1801300000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "delivery_fee_commune_rate" "town"
      SET "baseHome" = NULL, "baseDesk" = NULL
      WHERE ("town"."baseHome" IS NOT NULL OR "town"."baseDesk" IS NOT NULL) AND ${IN_OPTION_WITHOUT_CARRIER}`);
    await queryRunner.query(`
      DELETE FROM "delivery_fee_commune_rate" "town"
      WHERE num_nonnulls("baseHome", "baseDesk", "overrideHome", "overrideDesk", "deliveryEnabled", "deskEnabled") = 0
        AND ${IN_OPTION_WITHOUT_CARRIER}`);
  }

  public async down(): Promise<void> {
    await Promise.resolve();
  }
}
