import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AlreadyPaidChecked1799460000001 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "inventory_movement" VALIDATE CONSTRAINT "CHK_inventory_movement_already_paid"`,
    );
  }

  public down(): Promise<void> {
    return Promise.resolve();
  }
}
