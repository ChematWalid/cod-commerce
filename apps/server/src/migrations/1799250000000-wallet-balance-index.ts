import type { MigrationInterface, QueryRunner } from 'typeorm';

export class WalletBalanceIndex1799250000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_wallet_transaction_balance"`);
    await queryRunner.query(`CREATE INDEX "IDX_wallet_transaction_balance" ON "wallet_transaction" ("businessId", "walletId") INCLUDE ("amount", "type")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_wallet_transaction_balance"`);
    await queryRunner.query(`CREATE INDEX "IDX_wallet_transaction_balance" ON "wallet_transaction" ("businessId", "walletId") INCLUDE ("amount")`);
  }
}
