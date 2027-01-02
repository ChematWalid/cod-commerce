import { expiredPartitions, partitionRange } from '@cod/plugin-platform-partitions';
import { getMetadataArgsStorage } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { FinancePlugin } from '../../index';
import { walletTransactionPartitionPolicy } from '../../infrastructure/wallets/wallet-transaction-schema';

type EntityClass = abstract new (...args: never[]) => object;
const registered = Reflect.getMetadata('entities', FinancePlugin) as EntityClass[];

describe('the finance tables', () => {
  it('are the ones the plugin registers', () => {
    const { tables } = getMetadataArgsStorage();

    expect(registered.map((entity) => tables.find(({ target }) => target === entity)?.name)).toEqual([
      'wallet',
      'wallet_transaction',
      'finance_key',
      'carrier_charge_entry',
      'finance_settings',
      'carrier_collection',
      'carrier_collection_difference',
      'carrier_collection_order',
      'finance_due',
      'finance_due_entry',
      'expense',
      'expense_amount',
      'expense_change',
      'expense_entry',
      'ad_spend',
      'exchange_rate',
    ]);
  });

  it('never lose a month of the ledger, not even after five centuries', () => {
    const table = walletTransactionPartitionPolicy.table;
    const first = { table, name: `${table}_p202612`, ...partitionRange('month', new Date('2026-12-28')) };

    expect(walletTransactionPartitionPolicy).toMatchObject({ column: 'recordedAt', interval: 'month' });
    expect(walletTransactionPartitionPolicy.keepIf).toBeUndefined();
    expect(expiredPartitions(walletTransactionPartitionPolicy, [first], new Date('2526-12-28'))).toEqual([]);
  });
});
