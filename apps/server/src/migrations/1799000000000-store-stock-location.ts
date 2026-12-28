import type { MigrationInterface, QueryRunner } from 'typeorm';

export class StoreStockLocation1799000000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "store" ADD "stockLocationId" integer`);
    await queryRunner.query(
      `ALTER TABLE "store" ADD CONSTRAINT "REL_ecd97bbf7e1333d9d66eb7a40e" UNIQUE ("stockLocationId")`,
    );
    await queryRunner.query(
      `ALTER TABLE "store" ADD CONSTRAINT "FK_ecd97bbf7e1333d9d66eb7a40e3" FOREIGN KEY ("stockLocationId") REFERENCES "stock_location"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "store" DROP CONSTRAINT "FK_ecd97bbf7e1333d9d66eb7a40e3"`);
    await queryRunner.query(`ALTER TABLE "store" DROP CONSTRAINT "REL_ecd97bbf7e1333d9d66eb7a40e"`);
    await queryRunner.query(`ALTER TABLE "store" DROP COLUMN "stockLocationId"`);
  }
}
