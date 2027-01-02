import type { MigrationInterface, QueryRunner } from 'typeorm';

const INDEXES = [
  {
    name: 'cod_order_collected_day',
    definition: `"cod_order" ("businessId", (COALESCE("deliveredAt", "returnedAt", "statusSince")))`,
  },
  {
    name: 'cod_order_lost_day',
    definition: `"cod_order" ("businessId", "lostAt") WHERE "lostAt" IS NOT NULL`,
  },
  {
    name: 'cod_order_ad',
    definition: `"cod_order" ("businessId", ("attribution" ->> 'adId'), "id") WHERE "attribution" ->> 'adId' IS NOT NULL`,
  },
  {
    name: 'return_record_processed_day',
    definition: `"return_record" ("businessId", "processedAt") WHERE "processedAt" IS NOT NULL`,
  },
] as const;

const MEASURE_THE_INDEXED_EXPRESSIONS = 'ANALYZE "cod_order"';

export class ProfitRangeIndexes1800700000000 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const { name, definition } of INDEXES) {
      await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "${name}"`);
      await queryRunner.query(`CREATE INDEX CONCURRENTLY "${name}" ON ${definition}`);
    }
    await queryRunner.query(MEASURE_THE_INDEXED_EXPRESSIONS);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const { name } of INDEXES) await queryRunner.query(`DROP INDEX "${name}"`);
  }
}
