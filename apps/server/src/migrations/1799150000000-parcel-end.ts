import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

export class ParcelEnd1799150000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "parcel_end" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "codOrderId" bigint NOT NULL, "parcelId" bigint NOT NULL, "end" text NOT NULL, "endedAt" TIMESTAMP WITH TIME ZONE NOT NULL, "source" text NOT NULL, "rawStatus" text, "actorId" integer, "stageBefore" text NOT NULL, CONSTRAINT "CHK_parcel_end_source" CHECK ("source" IN ('carrier', 'staff')), CONSTRAINT "CHK_parcel_end_end" CHECK ("end" IN ('delivered', 'returned')), CONSTRAINT "CHK_parcel_end_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_1664801c1e65c3160cf5adf12ad" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(`CREATE INDEX "IDX_bdc206725438f8960d546a2306" ON "parcel_end" ("businessId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "parcel_end_parcel" ON "parcel_end" ("businessId", "parcelId")`);
    await queryRunner.query(
      `ALTER TABLE "parcel_end" ADD CONSTRAINT "FK_24d05a9454dc78e8175140ad35e" FOREIGN KEY ("businessId", "storeId", "codOrderId", "parcelId") REFERENCES "parcel"("businessId","storeId","codOrderId","id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(`ALTER TABLE "cod_order" ADD "endId" bigint`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'ParcelEnd1799150000000',
      lost: 'how and when parcels ended',
      when: ['"parcel_end"'],
    });
    await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "endId"`);
    await queryRunner.query(`DROP TABLE "parcel_end"`);
  }
}
