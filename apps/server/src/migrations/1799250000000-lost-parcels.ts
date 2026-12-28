import type { MigrationInterface, QueryRunner } from 'typeorm';

export class LostParcels1799250000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "cod_order" ADD "lostAt" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`ALTER TABLE "parcel_end" ADD "reason" text`);
    await queryRunner.query(`ALTER TABLE "parcel_end" DROP CONSTRAINT "CHK_parcel_end_end"`);
    await queryRunner.query(
      `ALTER TABLE "parcel_end" ADD CONSTRAINT "CHK_parcel_end_end" CHECK ("end" IN ('delivered', 'returned', 'lost'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "parcel_end" ADD CONSTRAINT "CHK_parcel_end_lost" CHECK ("end" <> 'lost' OR ("source" = 'staff' AND "reason" IS NOT NULL))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "parcel_end" DROP CONSTRAINT "CHK_parcel_end_lost"`);
    await queryRunner.query(`ALTER TABLE "parcel_end" DROP CONSTRAINT "CHK_parcel_end_end"`);
    await queryRunner.query(
      `ALTER TABLE "parcel_end" ADD CONSTRAINT "CHK_parcel_end_end" CHECK ("end" IN ('delivered', 'returned'))`,
    );
    await queryRunner.query(`ALTER TABLE "parcel_end" DROP COLUMN "reason"`);
    await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "lostAt"`);
  }
}
