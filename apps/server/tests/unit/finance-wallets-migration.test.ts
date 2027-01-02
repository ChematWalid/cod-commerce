import { WALLET_TRANSACTION_SCHEMA, WALLET_TRANSACTION_WALLET_FK_SQL } from '@cod/plugin-finance';
import type { QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { FinanceWallets1799200000000 } from '../../src/migrations/1799200000000-finance-wallets';
import { WalletBalanceIndex1799250000000 } from '../../src/migrations/1799250000000-wallet-balance-index';
import { StockPurchaseIdIndex1800500000002 } from '../../src/migrations/1800500000002-stock-purchase-id-index';
import { partitionsWithoutIndexSql } from '../../src/migrations/shared/partitioned-index';

const PURCHASE_INDEX = 'IDX_wallet_transaction_stock_purchase';
const PURCHASE_COLUMNS = `("businessId", "id") INCLUDE ("occurredAt") WHERE "type" = 'stock-purchase'`;
const LOOKUP = partitionsWithoutIndexSql({ table: 'wallet_transaction', index: PURCHASE_INDEX });

const statementsOf = async (run: (runner: QueryRunner) => Promise<void>): Promise<readonly string[]> => {
  const statements: string[] = [];
  const query = (sql: string) => {
    statements.push(sql);
    return Promise.resolve(sql === LOOKUP ? [{ name: 'wallet_transaction_p202701' }] : []);
  };
  await run({ query } as unknown as QueryRunner);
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
    const purchaseIndex = `CREATE INDEX "${PURCHASE_INDEX}" ON "wallet_transaction" ${PURCHASE_COLUMNS}`;
    expect([...ofLedger, purchaseIndex].join(';\n  ')).toBe(WALLET_TRANSACTION_SCHEMA.createSql);
  });

  it('go back to the first index when the second is undone', async () => {
    const created = await statementsOf((runner) => wallets.up(runner));
    const standing = withIndexRemade(created, await statementsOf((runner) => balanceIndex.up(runner)));

    const undone = withIndexRemade(standing, await statementsOf((runner) => balanceIndex.down(runner)));

    expect(standing).not.toEqual(created);
    expect(undone).toEqual(created);
  });
});

describe('the index of the stock purchases in the ledger', () => {
  const migration = new StockPurchaseIdIndex1800500000002();

  it('is built on each partition without blocking its writes, then attached', async () => {
    const part = 'wallet_transaction_p202701_stock_purchase';

    expect(migration.transaction).toBe(false);
    expect(await statementsOf((runner) => migration.up(runner))).toEqual([
      `DROP INDEX IF EXISTS "${PURCHASE_INDEX}"`,
      `CREATE INDEX "${PURCHASE_INDEX}" ON ONLY "wallet_transaction" ${PURCHASE_COLUMNS}`,
      LOOKUP,
      `DROP INDEX CONCURRENTLY IF EXISTS "${part}"`,
      `CREATE INDEX CONCURRENTLY "${part}" ON "wallet_transaction_p202701" ${PURCHASE_COLUMNS}`,
      `ALTER INDEX "${PURCHASE_INDEX}" ATTACH PARTITION "${part}"`,
    ]);
  });

  it('goes with its parts when it is undone', async () => {
    expect(await statementsOf((runner) => migration.down(runner))).toEqual([`DROP INDEX "${PURCHASE_INDEX}"`]);
  });
});
