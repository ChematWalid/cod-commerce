import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * P3.S4 (ADR 0004, D3406): the Vendure custom-field columns the quote becomes order totals through:
 * `order_line.quotedUnitPrice`, and `order.quotedShipping`, `quoteDiscounts` (JSON text), `orderNumber` and
 * `intakeChannel`. All nullable: orders made before P3.S4 and dashboard orders carry none.
 */
export class OrderIntakeCustomFields1795800000001 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "order" ADD "customFieldsQuotedshipping" integer`, undefined);
        await queryRunner.query(`ALTER TABLE "order" ADD "customFieldsQuotediscounts" text`, undefined);
        await queryRunner.query(`ALTER TABLE "order" ADD "customFieldsOrdernumber" character varying(255)`, undefined);
        await queryRunner.query(`ALTER TABLE "order" ADD "customFieldsIntakechannel" character varying(255)`, undefined);
        await queryRunner.query(`ALTER TABLE "order_line" ADD "customFieldsQuotedunitprice" integer`, undefined);
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "order_line" DROP COLUMN "customFieldsQuotedunitprice"`, undefined);
        await queryRunner.query(`ALTER TABLE "order" DROP COLUMN "customFieldsIntakechannel"`, undefined);
        await queryRunner.query(`ALTER TABLE "order" DROP COLUMN "customFieldsOrdernumber"`, undefined);
        await queryRunner.query(`ALTER TABLE "order" DROP COLUMN "customFieldsQuotediscounts"`, undefined);
        await queryRunner.query(`ALTER TABLE "order" DROP COLUMN "customFieldsQuotedshipping"`, undefined);
   }

}
