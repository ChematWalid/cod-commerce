import type { MigrationInterface, QueryRunner } from "typeorm";

/** Each list index: its name and what follows `ON`. */
const INDEXES: readonly (readonly [name: string, definition: string])[] = [
  ["cod_order_list_newest", `"cod_order" ("businessId", "storeId", "createdAt", "id")`],
  ["cod_order_list_business_newest", `"cod_order" ("businessId", "createdAt", "id")`],
  ["cod_order_list_wilaya", `"cod_order" ("businessId", "wilayaCode", "createdAt")`],
  ["cod_order_list_applied_offers", `"cod_order" USING gin ("appliedOffers" jsonb_path_ops)`],
  ["cod_order_list_search", `"cod_order" USING gin ("storeId", "searchText" gin_trgm_ops)`],
  ["cod_order_pending_twins", `"cod_order" ("businessId", "storeId", "phoneE164", "createdAt", "id") WHERE "status" = 'Pending'`],
  ["cod_order_item_product", `"cod_order_item" ("businessId", "productId", "codOrderId")`],
  ["cod_order_item_variant", `"cod_order_item" ("businessId", "variantId", "codOrderId")`],
];

/**
 * P4.S2 (D4215, ADR 0016 §4): the order list's indexes, built concurrently in a migration of their own (ADR 0016 §5),
 * so order intake keeps writing `cod_order` during the build. Only indexes an EXPLAIN on the seeded list used are kept
 * (docs/evidence/P4.S2/explain); the assignee, custom status and `offerIds` candidates were never chosen at 1 M
 * orders and are left out. Each build first drops an index of its name: a failed concurrent build leaves an
 * invalid one behind, which would make the rerun fail.
 * `down` runs plain statements: TypeORM reverts a migration inside a transaction whatever `transaction` says, and
 * `CONCURRENTLY` cannot run in one.
 */
export class CodOrderListIndexes1796000000004 implements MigrationInterface {
   name = "CodOrderListIndexes1796000000004";
   transaction = false;

   public async up(queryRunner: QueryRunner): Promise<void> {
        for (const [name, definition] of INDEXES) {
             await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "public"."${name}"`, undefined);
             await queryRunner.query(`CREATE INDEX CONCURRENTLY "${name}" ON ${definition}`, undefined);
        }
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        for (const [name] of [...INDEXES].reverse()) {
             await queryRunner.query(`DROP INDEX "public"."${name}"`, undefined);
        }
   }

}
