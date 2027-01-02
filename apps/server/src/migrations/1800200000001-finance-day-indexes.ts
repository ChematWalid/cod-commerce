import type { MigrationInterface, QueryRunner } from 'typeorm';

const INDEXES = [
  { name: 'carrier_collection_day', definition: `"carrier_collection" ("businessId", "occurredAt")` },
  { name: 'carrier_charge_entry_day', definition: `"carrier_charge_entry" ("businessId", "occurredAt")` },
  { name: 'finance_due_entry_day', definition: `"finance_due_entry" ("businessId", "occurredAt")` },
  { name: 'finance_due_of_order', definition: `"finance_due" ("businessId", "codOrderId")` },
] as const;

export class FinanceDayIndexes1800200000001 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const { name, definition } of INDEXES) {
      await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "${name}"`);
      await queryRunner.query(`CREATE INDEX CONCURRENTLY "${name}" ON ${definition}`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const { name } of INDEXES) await queryRunner.query(`DROP INDEX "${name}"`);
  }
}
