import type { MigrationInterface, QueryRunner } from "typeorm";

/** Orders rebuilt per statement; each batch commits on its own (`transaction = false`). */
const BATCH_SIZE = 10_000;

/**
 * One batch: the next orders by id after `$1`, their `searchText` rebuilt as `searchTextOf` of order-intake writes it:
 * the number, the buyer's name, the phone in E.164 and in local form, and every translated name of the order's
 * products (the line's `productId`, else its variant's), distinct and in code-point order, all through
 * `cod_normalize_for_search`. A row already right is not written again, so a rerun only touches stale rows. `+213` and
 * `0` are the country code and trunk prefix of `BUYER_PHONE_FORMAT` when this was written. Answers the batch's last id,
 * null once no order is left.
 */
export const COD_ORDER_SEARCH_TEXT_BATCH_SQL = `WITH batch AS (
  SELECT id FROM cod_order WHERE id > CAST($1 AS bigint) ORDER BY id LIMIT ${String(BATCH_SIZE)}
), rebuilt AS (
  SELECT o.id, cod_normalize_for_search(concat_ws(' ', o."orderNumber", o."customerName", o."phoneE164",
      CASE WHEN o."phoneE164" LIKE '+213%' THEN '0' || substr(o."phoneE164", 5) END,
      (SELECT string_agg(names.name, ' ' ORDER BY names.name COLLATE "C") FROM (
         SELECT DISTINCT t.name
           FROM cod_order_item i
           LEFT JOIN product_variant pv ON pv.id = i."variantId"
           JOIN product_translation t ON t."baseId" = COALESCE(i."productId", pv."productId")
          WHERE i."businessId" = o."businessId" AND i."storeId" = o."storeId" AND i."codOrderId" = o.id) names))) AS text
  FROM cod_order o JOIN batch ON batch.id = o.id
), updated AS (
  UPDATE cod_order o SET "searchText" = rebuilt.text FROM rebuilt
  WHERE o.id = rebuilt.id AND o."searchText" IS DISTINCT FROM rebuilt.text
)
SELECT max(id)::text AS last FROM batch`;

/** What the backfill runs its statements on: a migration's query runner, or a data source after a deploy. */
export interface SqlRunner {
  query(sql: string, parameters?: unknown[]): Promise<unknown>;
}

/** The last id a batch answered, or null when it found no order. */
function lastIdOf(rows: unknown): string | null {
  const [row] = Array.isArray(rows) ? (rows as { last: string | null }[]) : [];
  return row?.last ?? null;
}

/**
 * P4.S2 (D4205): the order list searches `cod_order.searchText`, now in search normal form (ADR 0014) with the local
 * phone and the product names. The batches commit one by one, so the table is never locked whole.
 * `down` does nothing: the previous text is lossy, and nothing reads it in a way the new text breaks.
 */
export class CodOrderSearchText1796000000003 implements MigrationInterface {
   name = "CodOrderSearchText1796000000003";
   transaction = false;

   /**
    * Rebuilds every order's `searchText` in id batches. Safe to rerun: run it once more after the deploy, since the
    * previous release may write old-style text until its last instance stops (D4205). A static method, not an exported
    * function: TypeORM loads every function a migration file exports as a migration class.
    */
   static async backfill(runner: SqlRunner): Promise<void> {
        let last: string | null = "0";
        while (last !== null) {
             last = lastIdOf(await runner.query(COD_ORDER_SEARCH_TEXT_BATCH_SQL, [last]));
        }
   }

   public async up(queryRunner: QueryRunner): Promise<void> {
        await CodOrderSearchText1796000000003.backfill(queryRunner);
   }

   public async down(): Promise<void> {
        // Nothing to undo: see the class comment.
   }

}
