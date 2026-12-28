import { WALLET_TRANSACTION_SCHEMA } from '@cod/plugin-finance';
import type { QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { FinanceWallets1799200000000 } from '../../src/migrations/1799200000000-finance-wallets';

describe('the finance wallets migration', () => {
  it('creates the ledger with the SQL of WALLET_TRANSACTION_SCHEMA', async () => {
    const statements: string[] = [];
    const runner = { query: (sql: string) => Promise.resolve(statements.push(sql)) } as unknown as QueryRunner;

    await new FinanceWallets1799200000000().up(runner);

    const ofLedger = statements.filter((sql) => sql.includes('wallet_transaction'));
    expect(ofLedger.join(';\n  ')).toBe(WALLET_TRANSACTION_SCHEMA.createSql);
  });
});
