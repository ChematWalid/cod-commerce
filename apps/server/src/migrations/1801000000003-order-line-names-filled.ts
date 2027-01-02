import type { MigrationInterface, QueryRunner } from 'typeorm';

const LINES_PER_BATCH = 10_000;
const TABLES = ['cod_order_item', 'cod_order_item_component'] as const;

const fillSql = (table: (typeof TABLES)[number]): string => `WITH batch AS (
  SELECT id, "storeId", "variantId" FROM ${table} WHERE id > CAST($1 AS bigint) ORDER BY id LIMIT ${String(LINES_PER_BATCH)}
), named AS (
  SELECT batch.id, (
    SELECT translation.name FROM product_variant_translation translation
    WHERE translation."baseId" = batch."variantId"
    ORDER BY (translation."languageCode" = channel."defaultLanguageCode") DESC, translation.id LIMIT 1
  ) AS name
  FROM batch JOIN store ON store.id = batch."storeId" JOIN channel ON channel.id = store."channelId"
), filled AS (
  UPDATE ${table} line SET "variantName" = named.name FROM named
  WHERE line.id = named.id AND line."variantName" IS NULL AND named.name IS NOT NULL
)
SELECT max(id)::text AS last FROM batch`;

export class OrderLineNamesFilled1801000000003 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of TABLES) {
      let last: string | null = '0';
      while (last !== null) {
        const rows = (await queryRunner.query(fillSql(table), [last])) as readonly { last: string | null }[];
        last = rows[0]?.last ?? null;
      }
    }
  }

  public async down(): Promise<void> {
    await Promise.resolve();
  }
}
