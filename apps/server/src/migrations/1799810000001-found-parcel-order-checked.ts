import type { MigrationInterface, QueryRunner } from 'typeorm';

const CONSTRAINTS = [
  ['cod_order', 'CHK_cod_order_found_parcel_of'],
  ['cod_order', 'FK_cod_order_found_parcel_of'],
  ['parcel', 'CHK_parcel_own_order'],
  ['parcel', 'FK_parcel_own_order'],
] as const;

const INDEXES = {
  cod_order_found_parcels_of: `INDEX CONCURRENTLY "cod_order_found_parcels_of" ON "cod_order" ("businessId", "foundParcelOfOrderId") WHERE "foundParcelOfOrderId" IS NOT NULL`,
  parcel_own_order: `UNIQUE INDEX CONCURRENTLY "parcel_own_order" ON "parcel" ("businessId", "ownOrderId") WHERE "ownOrderId" IS NOT NULL`,
};

export class FoundParcelOrderChecked1799810000001 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [name, index] of Object.entries(INDEXES)) {
      await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "${name}"`);
      await queryRunner.query(`CREATE ${index}`);
    }
    for (const [table, constraint] of CONSTRAINTS) {
      await queryRunner.query(`ALTER TABLE "${table}" VALIDATE CONSTRAINT "${constraint}"`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const name of Object.keys(INDEXES)) await queryRunner.query(`DROP INDEX IF EXISTS "${name}"`);
  }
}
