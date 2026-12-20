import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * The open order states as of P4.S4 (D4402). Written here, never imported: a past migration must not follow a later
 * change of `OPEN_ORDER_STATES`; a unit test checks the two still agree.
 */
export const OPEN_ASSIGNEE_STATES = ["Pending", "Scheduled"] as const;

const NAME = "cod_order_open_assignee";
const STATES = OPEN_ASSIGNEE_STATES.map((state) => `'${state}'`).join(",");

/**
 * P4.S4 (D4403, ADR 0016 §4): each assignee's open orders, for distribution's load counts and the reclaim scan.
 * Partial, built concurrently in a migration of its own (ADR 0016 §5), so order intake keeps writing `cod_order`
 * during the build. The build first drops an index of its name: a failed concurrent build leaves an invalid one
 * behind, which would make the rerun fail. `down` runs a plain statement: TypeORM reverts a migration inside a
 * transaction whatever `transaction` says, and `CONCURRENTLY` cannot run in one.
 */
export class CodOrderOpenAssigneeIndex1796200000001 implements MigrationInterface {
   name = "CodOrderOpenAssigneeIndex1796200000001";
   transaction = false;

   public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "public"."${NAME}"`, undefined);
        await queryRunner.query(
             `CREATE INDEX CONCURRENTLY "${NAME}" ON "cod_order" ("businessId", "assigneeId") WHERE "status" IN (${STATES}) AND "isSpam" = false`,
             undefined,
        );
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."${NAME}"`, undefined);
   }

}
