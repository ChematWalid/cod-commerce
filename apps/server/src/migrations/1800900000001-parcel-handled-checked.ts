import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ParcelHandledChecked1800900000001 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "parcel" VALIDATE CONSTRAINT "CHK_parcel_handled"`);
  }

  public down(): Promise<void> {
    return Promise.resolve();
  }
}
