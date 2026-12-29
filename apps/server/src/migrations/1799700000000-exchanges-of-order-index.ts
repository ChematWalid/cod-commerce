import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ExchangesOfOrderIndex1799700000000 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "cod_order_exchanges_of"`);
    await queryRunner.query(
      `CREATE INDEX CONCURRENTLY "cod_order_exchanges_of" ON "cod_order" ("businessId", "exchangeOfOrderId") WHERE "exchangeOfOrderId" IS NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "cod_order_exchanges_of"`);
  }
}
