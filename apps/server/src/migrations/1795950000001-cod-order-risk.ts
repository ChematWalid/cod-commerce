import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * P4.S6 (D4605, D4610 g): the suspicious flag on `cod_order`.
 * - `riskLevel` (`suspicious` when a flag rule matched at intake) and `riskReasons` (`RULE:<ruleId>` per matched rule):
 *   nullable without a default, so orders placed before stay unflagged and no table is rewritten.
 */
export class CodOrderRisk1795950000001 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "cod_order" ADD "riskLevel" text`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" ADD "riskReasons" text array`, undefined);
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "riskReasons"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "riskLevel"`, undefined);
   }

}
