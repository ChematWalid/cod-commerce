import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

export class PackagingUses1800000000001 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "packaging_use" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "codOrderId" bigint NOT NULL, "packagingId" bigint NOT NULL, "isWanted" boolean NOT NULL, "unitCost" integer, "journalledStage" text NOT NULL DEFAULT 'unsent', CONSTRAINT "CHK_packaging_use_stage" CHECK ("journalledStage" IN ('unsent', 'away', 'restocked', 'damaged', 'lost')), CONSTRAINT "CHK_packaging_use_cost" CHECK ("unitCost" >= 0), CONSTRAINT "CHK_packaging_use_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_441b8eac0580cb402fca98a8292" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_c908bfbed1fd2edce287a084e6" ON "packaging_use" ("businessId")`);
    await queryRunner.query(`CREATE INDEX "packaging_use_packaging" ON "packaging_use" ("businessId", "storeId", "packagingId", "journalledStage")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "packaging_use_scope" ON "packaging_use" ("businessId", "storeId", "codOrderId", "packagingId")`);
    await queryRunner.query(`ALTER TABLE "packaging_use" ADD CONSTRAINT "FK_578bc9c418b407c8089f1ef5d71" FOREIGN KEY ("businessId", "storeId", "codOrderId") REFERENCES "cod_order"("businessId","storeId","id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "packaging_use" ADD CONSTRAINT "FK_083294c67757ef863e0987f4196" FOREIGN KEY ("businessId", "storeId", "packagingId") REFERENCES "packaging"("businessId","storeId","id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'PackagingUses1800000000001',
      lost: 'the packaging each order used and its cost',
      when: ['"packaging_use"'],
    });
    await queryRunner.query(`DROP TABLE "packaging_use"`);
  }
}
