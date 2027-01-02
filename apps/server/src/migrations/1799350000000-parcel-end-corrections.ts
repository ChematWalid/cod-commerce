import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

const RETURN_CHECKS = {
  CHK_return_record_state: [
    `"state" IN ('planned', 'open', 'processed', 'void', 'reversed')`,
    `"state" IN ('planned', 'open', 'processed', 'void')`,
  ],
  CHK_return_record_processed: [
    `("processedAt" IS NOT NULL) = ("state" IN ('processed', 'reversed')) AND ("processedAt" IS NULL OR "processedById" IS NOT NULL)`,
    `("processedAt" IS NOT NULL) = ("state" = 'processed') AND ("state" <> 'processed' OR "processedById" IS NOT NULL)`,
  ],
  CHK_return_record_conflict: [
    `"conflictAt" IS NULL OR ("state" IN ('void', 'planned', 'open') AND "kind" = 'exchange')`,
    `"conflictAt" IS NULL OR ("state" = 'void' AND "kind" = 'exchange')`,
  ],
} as const;

export class ParcelEndCorrections1799350000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "parcel" ADD "checksStoppedAt" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`ALTER TABLE "parcel" ADD "reopenedAt" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`ALTER TABLE "parcel" ADD "lastReportedAt" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`ALTER TABLE "order_settings" ADD "carrierSilenceDays" integer`);
    await queryRunner.query(
      `ALTER TABLE "order_settings" ADD CONSTRAINT "CHK_order_settings_silence" CHECK ("carrierSilenceDays" BETWEEN 3 AND 60)`,
    );
    await queryRunner.query(
      `CREATE TABLE "parcel_end_correction" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "parcelId" bigint NOT NULL, "endId" bigint NOT NULL, "to" text NOT NULL, "source" text NOT NULL, "actorId" integer, "note" text, "correctedAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_parcel_end_correction_source" CHECK ("source" IN ('carrier', 'staff')), CONSTRAINT "CHK_parcel_end_correction_to" CHECK ("to" IN ('on_the_way', 'delivered', 'returned', 'lost')), CONSTRAINT "CHK_parcel_end_correction_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_6779c341a0d7ccbae10bdd41a3d" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_e05f70102cda7d53cbc747e379" ON "parcel_end_correction" ("businessId")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "parcel_end_correction_end" ON "parcel_end_correction" ("businessId", "endId")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "parcel_end_correction_scope" ON "parcel_end_correction" ("businessId", "storeId", "parcelId", "id")`,
    );
    await queryRunner.query(`ALTER TABLE "parcel_end" ADD "afterCorrectionId" bigint`);
    await queryRunner.query(`DROP INDEX "parcel_end_parcel"`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "parcel_end_first" ON "parcel_end" ("businessId", "parcelId") WHERE "afterCorrectionId" IS NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "parcel_end_after_correction" ON "parcel_end" ("businessId", "afterCorrectionId") WHERE "afterCorrectionId" IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "parcel_end_scope" ON "parcel_end" ("businessId", "storeId", "parcelId", "id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "parcel_end_correction" ADD CONSTRAINT "FK_8b7343dc8f0101bcdd4762114d7" FOREIGN KEY ("businessId", "storeId", "parcelId", "endId") REFERENCES "parcel_end"("businessId","storeId","parcelId","id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "parcel_end" ADD CONSTRAINT "FK_e43e7a8912fd62e29f6db22e366" FOREIGN KEY ("businessId", "storeId", "parcelId", "afterCorrectionId") REFERENCES "parcel_end_correction"("businessId","storeId","parcelId","id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    for (const [name, [check]] of Object.entries(RETURN_CHECKS)) await this.replace(queryRunner, name, check);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'ParcelEndCorrections1799350000000',
      lost: 'corrected parcel ends, when carriers last reported, stopped checks, reopened parcels and the days of silence stores set',
      when: [
        '"parcel_end_correction"',
        '"order_settings" WHERE "carrierSilenceDays" IS NOT NULL',
        '"parcel" WHERE num_nonnulls("checksStoppedAt", "reopenedAt", "lastReportedAt") > 0',
      ],
    });
    for (const [name, [, check]] of Object.entries(RETURN_CHECKS)) await this.replace(queryRunner, name, check);
    await queryRunner.query(`ALTER TABLE "parcel_end" DROP CONSTRAINT "FK_e43e7a8912fd62e29f6db22e366"`);
    await queryRunner.query(`DROP TABLE "parcel_end_correction"`);
    await queryRunner.query(`DROP INDEX "parcel_end_scope"`);
    await queryRunner.query(`DROP INDEX "parcel_end_after_correction"`);
    await queryRunner.query(`DROP INDEX "parcel_end_first"`);
    await queryRunner.query(`CREATE UNIQUE INDEX "parcel_end_parcel" ON "parcel_end" ("businessId", "parcelId")`);
    await queryRunner.query(`ALTER TABLE "parcel_end" DROP COLUMN "afterCorrectionId"`);
    await queryRunner.query(`ALTER TABLE "order_settings" DROP CONSTRAINT "CHK_order_settings_silence"`);
    await queryRunner.query(`ALTER TABLE "order_settings" DROP COLUMN "carrierSilenceDays"`);
    await queryRunner.query(`ALTER TABLE "parcel" DROP COLUMN "lastReportedAt"`);
    await queryRunner.query(`ALTER TABLE "parcel" DROP COLUMN "reopenedAt"`);
    await queryRunner.query(`ALTER TABLE "parcel" DROP COLUMN "checksStoppedAt"`);
  }

  private async replace(queryRunner: QueryRunner, name: string, check: string): Promise<void> {
    await queryRunner.query(`ALTER TABLE "return_record" DROP CONSTRAINT "${name}"`);
    await queryRunner.query(`ALTER TABLE "return_record" ADD CONSTRAINT "${name}" CHECK (${check})`);
  }
}
