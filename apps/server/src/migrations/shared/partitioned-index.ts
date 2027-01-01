import type { QueryRunner } from 'typeorm';

export interface PartitionedIndex {
  readonly table: string;
  readonly index: string;
  readonly columns: string;
  readonly partSuffix: string;
}

type NamedIndex = Pick<PartitionedIndex, 'table' | 'index'>;

export const partitionsWithoutIndexSql = ({ table, index }: NamedIndex): string =>
  `SELECT part.relname AS "name" FROM pg_inherits child
  JOIN pg_class part ON part.oid = child.inhrelid
  WHERE child.inhparent = '${table}'::regclass AND NOT EXISTS (
    SELECT 1 FROM pg_index own JOIN pg_inherits attached ON attached.inhrelid = own.indexrelid
    WHERE own.indrelid = part.oid AND attached.inhparent = '"${index}"'::regclass)
  ORDER BY part.relname`;

export async function createPartitionedIndex(
  queryRunner: QueryRunner,
  { table, index, columns, partSuffix }: PartitionedIndex,
): Promise<void> {
  await queryRunner.query(`DROP INDEX IF EXISTS "${index}"`);
  await queryRunner.query(`CREATE INDEX "${index}" ON ONLY "${table}" ${columns}`);
  const partitions = (await queryRunner.query(partitionsWithoutIndexSql({ table, index }))) as readonly {
    readonly name: string;
  }[];
  for (const { name } of partitions) {
    const part = `${name}_${partSuffix}`;
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "${part}"`);
    await queryRunner.query(`CREATE INDEX CONCURRENTLY "${part}" ON "${name}" ${columns}`);
    await queryRunner.query(`ALTER INDEX "${index}" ATTACH PARTITION "${part}"`);
  }
}
