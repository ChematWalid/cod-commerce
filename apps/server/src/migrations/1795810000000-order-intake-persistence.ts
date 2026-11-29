import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Post-P3 audit (#352, #353, D3534): what intake took but never stored.
 * - `cod_order`: the address as typed (`address`, null when none was given, so the commune code standing in for
 *   Vendure's street line no longer passes for one), the buyer's note (`buyerNote`) and the overweight fee the form
 *   showed (`overweightFeeShown`), the text bounded like the draft (`BUYER_ADDRESS_MAX`, `BUYER_NOTE_MAX`).
 * - `cod_order_item`: each line's product (`productId`), kind (`cart` | `gift` | `addon`), list price
 *   (`originalUnitPrice`), gifting offer (`giftOfferId`), add-on offer (`addonOfferId`) and parent variant
 *   (`parentVariantId`), from the verified token and the built order.
 * - Vendure: `order.buyerNote`; `order_line.giftOfferId` on gift lines and `addonOfferId` / `addonParentVariantId`
 *   on add-on lines, so neither merges with a paid line of the same variant and price.
 * Every column is nullable without a default, so rows recorded before stay as they are and Postgres rewrites no table.
 */
export class OrderIntakePersistence1795810000000 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "cod_order" ADD "address" character varying(500)`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" ADD "buyerNote" character varying(2000)`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" ADD "overweightFeeShown" integer`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order_item" ADD "productId" integer`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order_item" ADD "kind" text`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order_item" ADD "originalUnitPrice" integer`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order_item" ADD "giftOfferId" bigint`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order_item" ADD "addonOfferId" bigint`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order_item" ADD "parentVariantId" integer`, undefined);
        await queryRunner.query(`ALTER TABLE "order" ADD "customFieldsBuyernote" text`, undefined);
        await queryRunner.query(`ALTER TABLE "order_line" ADD "customFieldsGiftofferid" character varying(255)`, undefined);
        await queryRunner.query(`ALTER TABLE "order_line" ADD "customFieldsAddonofferid" character varying(255)`, undefined);
        await queryRunner.query(`ALTER TABLE "order_line" ADD "customFieldsAddonparentvariantid" character varying(255)`, undefined);
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "order_line" DROP COLUMN "customFieldsAddonparentvariantid"`, undefined);
        await queryRunner.query(`ALTER TABLE "order_line" DROP COLUMN "customFieldsAddonofferid"`, undefined);
        await queryRunner.query(`ALTER TABLE "order_line" DROP COLUMN "customFieldsGiftofferid"`, undefined);
        await queryRunner.query(`ALTER TABLE "order" DROP COLUMN "customFieldsBuyernote"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order_item" DROP COLUMN "parentVariantId"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order_item" DROP COLUMN "addonOfferId"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order_item" DROP COLUMN "giftOfferId"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order_item" DROP COLUMN "originalUnitPrice"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order_item" DROP COLUMN "kind"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order_item" DROP COLUMN "productId"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "overweightFeeShown"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "buyerNote"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "address"`, undefined);
   }

}
