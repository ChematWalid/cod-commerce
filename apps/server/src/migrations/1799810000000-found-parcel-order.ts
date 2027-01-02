import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

export class FoundParcelOrder1799810000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "cod_order" ADD "foundParcelOfOrderId" bigint, ADD CONSTRAINT "CHK_cod_order_found_parcel_of" CHECK ("foundParcelOfOrderId" <> "id") NOT VALID, ADD CONSTRAINT "FK_cod_order_found_parcel_of" FOREIGN KEY ("businessId", "storeId", "foundParcelOfOrderId") REFERENCES "cod_order"("businessId","storeId","id") ON DELETE NO ACTION ON UPDATE NO ACTION NOT VALID`,
    );
    await queryRunner.query(
      `ALTER TABLE "parcel" ADD "sentOrder" jsonb, ADD "ownOrderId" bigint, ADD CONSTRAINT "CHK_parcel_own_order" CHECK ("ownOrderId" IS NULL OR "foundNumber" IS NOT NULL) NOT VALID, ADD CONSTRAINT "FK_parcel_own_order" FOREIGN KEY ("businessId", "storeId", "ownOrderId") REFERENCES "cod_order"("businessId","storeId","id") ON DELETE NO ACTION ON UPDATE NO ACTION NOT VALID`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'FoundParcelOrder1799810000000',
      lost: 'the orders made for found parcels and what those parcels were sent with',
      when: [
        '"cod_order" WHERE "foundParcelOfOrderId" IS NOT NULL',
        '"parcel" WHERE num_nonnulls("ownOrderId", "sentOrder") > 0',
      ],
    });
    await queryRunner.query(
      `ALTER TABLE "parcel" DROP CONSTRAINT "FK_parcel_own_order", DROP CONSTRAINT "CHK_parcel_own_order", DROP COLUMN "ownOrderId", DROP COLUMN "sentOrder"`,
    );
    await queryRunner.query(
      `ALTER TABLE "cod_order" DROP CONSTRAINT "FK_cod_order_found_parcel_of", DROP CONSTRAINT "CHK_cod_order_found_parcel_of", DROP COLUMN "foundParcelOfOrderId"`,
    );
  }
}
