import type { MigrationInterface, QueryRunner } from 'typeorm';

const ORDERS_PER_BATCH = 10_000;

const ORDER_DISCOUNT = `(SELECT COALESCE(SUM(CAST(discount->>'amount' AS bigint)), 0)
      FROM "order" placed
      CROSS JOIN LATERAL jsonb_array_elements(CAST(NULLIF(placed."customFieldsQuotediscounts", '') AS jsonb)) discount
      WHERE placed.id = held."orderId" AND discount->>'offerId' = used.offer->>'offerId')`;

const SAVED_ON_ITS_OWN_LINES = `(SELECT COALESCE(SUM(GREATEST(line."originalUnitPrice" - line."unitPrice", 0) * CAST(line.quantity AS bigint)), 0)
      FROM cod_order_item line
      WHERE line."businessId" = held."businessId" AND line."storeId" = held."storeId" AND line."codOrderId" = held.id
        AND line."offerIds" = ARRAY[CAST(used.offer->>'offerId' AS bigint)])`;

const FILL = `WITH batch AS (
  SELECT id FROM cod_order WHERE id > CAST($1 AS bigint) ORDER BY id LIMIT ${String(ORDERS_PER_BATCH)}
), filled AS (
  UPDATE cod_order held SET "appliedOffers" = (
    SELECT jsonb_agg(jsonb_build_object('amount', ${ORDER_DISCOUNT} + ${SAVED_ON_ITS_OWN_LINES}) || used.offer
      ORDER BY used.position)
    FROM jsonb_array_elements(held."appliedOffers") WITH ORDINALITY AS used(offer, position)
  )
  FROM batch WHERE held.id = batch.id AND held."appliedOffers" <> '[]'
)
SELECT max(id)::text AS last FROM batch`;

export class AppliedOfferAmounts1801100000000 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    let last: string | null = '0';
    while (last !== null) {
      const rows = (await queryRunner.query(FILL, [last])) as readonly { last: string | null }[];
      last = rows[0]?.last ?? null;
    }
  }

  public async down(): Promise<void> {
    await Promise.resolve();
  }
}
