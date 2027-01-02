import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ReturnOfExchangeIndex1800300000003 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "return_record_of_exchange"`);
    await queryRunner.query(
      `CREATE INDEX CONCURRENTLY "return_record_of_exchange" ON "return_record" ("businessId", "exchangeOrderId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "return_record_of_exchange"`);
  }
}
