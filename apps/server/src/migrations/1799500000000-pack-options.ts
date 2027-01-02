import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

export class PackOptions1799500000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "catalog_pack_option" ("businessId" bigint NOT NULL, "storeId" bigint, "packVariantId" integer NOT NULL, "position" integer NOT NULL, "packProductId" integer NOT NULL, "productId" integer NOT NULL, "variantId" integer, "quantity" integer NOT NULL, CONSTRAINT "CHK_catalog_pack_option_quantity" CHECK ("quantity" > 0), CONSTRAINT "CHK_catalog_pack_option_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_efa716a406aa33ce0540baa3fdf" PRIMARY KEY ("packVariantId", "position"))`,
    );
    await queryRunner.query(`CREATE INDEX "IDX_f3340bfc1769aaf1e6391444ab" ON "catalog_pack_option" ("businessId")`);
    await queryRunner.query(
      `CREATE INDEX "catalog_pack_option_pack" ON "catalog_pack_option" ("businessId", "packProductId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "catalog_pack_option_product" ON "catalog_pack_option" ("businessId", "productId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'PackOptions1799500000000',
      lost: 'what the packs of stores hold',
      when: ['"catalog_pack_option"'],
    });
    await queryRunner.query(`DROP TABLE "catalog_pack_option"`);
  }
}
