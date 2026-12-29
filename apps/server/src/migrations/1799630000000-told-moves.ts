import type { MigrationInterface, QueryRunner } from 'typeorm';

const MARK_MOVES_IN_THE_TOLD_NET_SQL = `
  WITH "settled" AS (
    SELECT move."movementId", move."businessId", move."storeId", move."codOrderId", move."variantId", goods."journalledNet",
      COALESCE(sum(move."units") FILTER (WHERE move."isCounted") OVER (
        PARTITION BY move."businessId", move."storeId", move."codOrderId", move."variantId" ORDER BY move."movementId"
      ), 0) AS "net"
    FROM "goods_move" move
    JOIN "fulfillment" fulfilment ON fulfilment."id" = move."fulfilmentId" AND fulfilment."state" <> 'Pending'
    JOIN "goods_out" goods ON goods."businessId" = move."businessId" AND goods."storeId" = move."storeId"
      AND goods."codOrderId" = move."codOrderId" AND goods."variantId" = move."variantId"
  ), "last_told" AS (
    SELECT "businessId", "storeId", "codOrderId", "variantId", max("movementId") AS "movementId"
    FROM "settled" WHERE "net" = "journalledNet"
    GROUP BY "businessId", "storeId", "codOrderId", "variantId"
  )
  UPDATE "goods_move" move SET "isTold" = true
  FROM "settled" JOIN "last_told" USING ("businessId", "storeId", "codOrderId", "variantId")
  WHERE move."movementId" = "settled"."movementId" AND "settled"."movementId" <= "last_told"."movementId"`;

const NET_OF_TOLD_MOVES_SQL = `
  UPDATE "goods_out" goods SET "journalledNet" = told."net"
  FROM (
    SELECT "businessId", "storeId", "codOrderId", "variantId", sum("units") AS "net"
    FROM "goods_move" WHERE "isTold" AND "isCounted"
    GROUP BY "businessId", "storeId", "codOrderId", "variantId"
  ) told
  WHERE goods."businessId" = told."businessId" AND goods."storeId" = told."storeId"
    AND goods."codOrderId" = told."codOrderId" AND goods."variantId" = told."variantId"`;

export class ToldMoves1799630000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "goods_move" ADD "isTold" boolean NOT NULL DEFAULT false`);
    await queryRunner.query(MARK_MOVES_IN_THE_TOLD_NET_SQL);
    await queryRunner.query(`ALTER TABLE "goods_out" DROP COLUMN "journalledNet"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "goods_out" ADD "journalledNet" integer NOT NULL DEFAULT 0`);
    await queryRunner.query(NET_OF_TOLD_MOVES_SQL);
    await queryRunner.query(`ALTER TABLE "goods_move" DROP COLUMN "isTold"`);
  }
}
