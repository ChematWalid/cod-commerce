import type { MigrationInterface, QueryRunner } from 'typeorm';

export class NeverSentAfterCountChecked1800200000001 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "inventory_movement" VALIDATE CONSTRAINT "CHK_inventory_movement_reason"`);
  }

  public down(): Promise<void> {
    return Promise.resolve();
  }
}
