import { WALLET_TRANSACTION_SCHEMA, WALLET_TRANSACTION_WALLET_FK_SQL } from '@cod/plugin-finance';
import type { QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { FinanceWallets1799200000000 } from '../../src/migrations/1799200000000-finance-wallets';
import { WalletBalanceIndex1799250000000 } from '../../src/migrations/1799250000000-wallet-balance-index';

const statementsOf = async (run: (runner: QueryRunner) => Promise<void>): Promise<readonly string[]> => {
  const statements: string[] = [];
  await run({ query: (sql: string) => Promise.resolve(statements.push(sql)) } as unknown as QueryRunner);
  return statements;
};

const withIndexRemade = (
  standing: readonly string[],
  [drop, create, ...rest]: readonly string[],
): readonly string[] => {
  const name = drop?.replace(/^DROP INDEX /, '');
  const replaced = standing.filter((sql) => sql.startsWith(`CREATE INDEX ${String(name)} `));
  expect([replaced.length, rest]).toEqual([1, []]);
  expect(create).toContain(`CREATE INDEX ${String(name)} `);
  return standing.map((sql) => (replaced.includes(sql) ? String(create) : sql));
};

describe('the finance wallets migrations', () => {
  const [wallets, balanceIndex] = [new FinanceWallets1799200000000(), new WalletBalanceIndex1799250000000()];

  it('together leave the ledger the plugin exports, its foreign key last', async () => {
    const created = await statementsOf((runner) => wallets.up(runner));
    const standing = withIndexRemade(created, await statementsOf((runner) => balanceIndex.up(runner)));

    const ofLedger = standing.filter((sql) => sql.includes('wallet_transaction'));
    expect(ofLedger.pop()).toBe(WALLET_TRANSACTION_WALLET_FK_SQL);
    expect(ofLedger.join(';\n  ')).toBe(WALLET_TRANSACTION_SCHEMA.createSql);
  });

  it('go back to the first index when the second is undone', async () => {
    const created = await statementsOf((runner) => wallets.up(runner));
    const standing = withIndexRemade(created, await statementsOf((runner) => balanceIndex.up(runner)));

    const undone = withIndexRemade(standing, await statementsOf((runner) => balanceIndex.down(runner)));

    expect(standing).not.toEqual(created);
    expect(undone).toEqual(created);
  });
});
