import type { MigrationInterface, QueryRunner } from 'typeorm';

const INDEX = 'IDX_inventory_movement_reason_time';
const COLUMNS = '("businessId", "storeId", "reason", "recordedAt")';

export const PARTITIONS_WITHOUT_INDEX_SQL = `SELECT part.relname AS "name" FROM pg_inherits child
  JOIN pg_class part ON part.oid = child.inhrelid
  WHERE child.inhparent = 'inventory_movement'::regclass AND NOT EXISTS (
    SELECT 1 FROM pg_index own JOIN pg_inherits attached ON attached.inhrelid = own.indexrelid
    WHERE own.indrelid = part.oid AND attached.inhparent = '"${INDEX}"'::regclass)
  ORDER BY part.relname`;

export class MovementReasonIndex1799450000000 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "${INDEX}"`);
    await queryRunner.query(`CREATE INDEX "${INDEX}" ON ONLY "inventory_movement" ${COLUMNS}`);
    const partitions = (await queryRunner.query(PARTITIONS_WITHOUT_INDEX_SQL)) as readonly { readonly name: string }[];
    for (const { name } of partitions) {
      const part = `${name}_reason_time`;
      await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "${part}"`);
      await queryRunner.query(`CREATE INDEX CONCURRENTLY "${part}" ON "${name}" ${COLUMNS}`);
      await queryRunner.query(`ALTER INDEX "${INDEX}" ATTACH PARTITION "${part}"`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "${INDEX}"`);
  }
}
