import type { MigrationInterface, QueryRunner } from 'typeorm';

export class MovedToOptionChecked1801000000001 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const name of ['reason', 'transfer']) {
      await queryRunner.query(
        `ALTER TABLE "inventory_movement" VALIDATE CONSTRAINT "CHK_inventory_movement_${name}"`,
      );
    }
  }

  public down(): Promise<void> {
    return Promise.resolve();
  }
}
