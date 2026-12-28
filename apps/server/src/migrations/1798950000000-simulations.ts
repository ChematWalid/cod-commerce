import type { MigrationInterface, QueryRunner } from "typeorm";

export class Simulations1798950000000 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "cod_simulation" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "name" text NOT NULL, "inputs" jsonb NOT NULL, "idempotencyKey" uuid NOT NULL, "bodyHash" text NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_cod_simulation_business_wide" CHECK ("storeId" IS NULL), CONSTRAINT "PK_46e0ca373cecbfa6306b3507d9e" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_87b3881ff0a24c395f1af16d57" ON "cod_simulation" ("businessId") `, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_cod_simulation_idempotency_key" ON "cod_simulation" ("businessId", "idempotencyKey") `, undefined);
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."UQ_cod_simulation_idempotency_key"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_87b3881ff0a24c395f1af16d57"`, undefined);
        await queryRunner.query(`DROP TABLE "cod_simulation"`, undefined);
   }

}
