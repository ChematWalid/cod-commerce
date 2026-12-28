import type { MigrationInterface, QueryRunner } from 'typeorm';

export class HeldCashIndex1799500000001 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "cod_order" VALIDATE CONSTRAINT "CHK_cod_order_payout_state"`);
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "cod_order_held_cash"`);
    await queryRunner.query(
      `CREATE INDEX CONCURRENTLY "cod_order_held_cash" ON "cod_order" ("businessId", "carrierAccountId", "id") WHERE "payoutState" IS NULL AND ("deliveredAt" IS NOT NULL OR "returnedCash" IS NOT NULL)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "cod_order_held_cash"`);
  }
}
