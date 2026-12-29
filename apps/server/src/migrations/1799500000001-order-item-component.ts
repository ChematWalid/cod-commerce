import type { MigrationInterface, QueryRunner } from 'typeorm';

export class OrderItemComponent1799500000001 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "order_line" ADD "customFieldsIspackcontent" boolean`);
    await queryRunner.query(
      `CREATE TABLE "cod_order_item_component" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "itemId" bigint NOT NULL, "productId" integer NOT NULL, "variantId" integer NOT NULL, "quantity" integer NOT NULL, "acceptedQuantity" integer, "listPrice" integer NOT NULL, "shareTotal" integer NOT NULL, CONSTRAINT "CHK_cod_order_item_component_accepted" CHECK ("acceptedQuantity" BETWEEN 0 AND "quantity"), CONSTRAINT "CHK_cod_order_item_component_share" CHECK ("shareTotal" >= 0), CONSTRAINT "CHK_cod_order_item_component_list_price" CHECK ("listPrice" >= 0), CONSTRAINT "CHK_cod_order_item_component_quantity" CHECK ("quantity" > 0), CONSTRAINT "CHK_cod_order_item_component_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_3b1b938550cc64aea0e043626b2" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_c2bd3a960f3b8f370b05c597d7" ON "cod_order_item_component" ("businessId")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "cod_order_item_component_once" ON "cod_order_item_component" ("businessId", "itemId", "variantId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "cod_order_item_component_variant" ON "cod_order_item_component" ("businessId", "variantId", "itemId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "cod_order_item_component_product" ON "cod_order_item_component" ("businessId", "productId", "itemId")`,
    );
    await queryRunner.query(
      `ALTER TABLE "cod_order_item_component" ADD CONSTRAINT "FK_42f4f4641f3cf9c29b71a36f042" FOREIGN KEY ("businessId", "storeId", "itemId") REFERENCES "cod_order_item"("businessId", "storeId", "id") ON DELETE CASCADE ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const held: unknown = await queryRunner.query(
      `SELECT 1 FROM "cod_order_item_component" UNION ALL SELECT 1 FROM "order_line" WHERE "customFieldsIspackcontent" LIMIT 1`,
    );
    if (Array.isArray(held) && held.length > 0) {
      throw new Error('Cannot revert OrderItemComponent1799500000001: orders that hold packs exist');
    }
    await queryRunner.query(`DROP TABLE "cod_order_item_component"`);
    await queryRunner.query(`ALTER TABLE "order_line" DROP COLUMN "customFieldsIspackcontent"`);
  }
}
