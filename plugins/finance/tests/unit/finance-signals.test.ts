import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { metrics } from '@opentelemetry/api';
import type { RequestContext } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LedgerEntry } from '../../domain/wallets/ledger-types';
import { FinanceSignals } from '../../infrastructure/finance.signals';
import { committingBus, recordedSignals } from '../fakes/signal-recorder';

const SCOPE = new RequestTenantScope({} as RequestContext, toBusinessId('9'));
const ENTRY: LedgerEntry = {
  walletId: '7',
  type: 'stock-purchase',
  amount: -9_000,
  currency: 'DZD',
  occurredAt: new Date(0),
  storeId: '5',
  item: { itemType: 'variant', itemId: '42', itemName: 'Kaftan', quantity: 10 },
  note: 'from Sara',
};

function booted() {
  const recorded = recordedSignals();
  const { bus, commit } = committingBus();
  const signals = new FinanceSignals(bus);
  signals.onApplicationBootstrap();
  return { signals, commit, ...recorded };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('finance signals', () => {
  it('start every type of wallet entry at 0', () => {
    const { seeded, added } = booted();

    expect(seeded).toEqual(
      [
        ...['stock-purchase', 'stock-purchase-correction', 'carrier-payout', 'carrier-charge-paid'],
        ...['add-cash', 'spend', 'transfer-in'],
        ...['transfer-out', 'balance-correction', 'capital-add', 'capital-reduce', 'buyer-refund'],
        ...['carrier-compensation', 'carrier-compensation-returned', 'expense', 'expense-correction'],
        ...['ad-spend', 'ad-spend-correction', 'salary', 'salary-correction', 'undo'],
      ].map((type) => ['finance_ledger_entries_total', { type }]),
    );
    expect(added).toEqual([]);
  });

  it('count a ledger entry once by its type alone, only after the commit', async () => {
    const { signals, commit, added } = booted();

    await signals.posted(SCOPE, '1', ENTRY);
    expect(added).toEqual([]);
    commit();

    expect(added).toEqual([['finance_ledger_entries_total', 1, { type: 'stock-purchase' }]]);
  });

  it('log ids, the type and the amount, never a name or a note', async () => {
    const { signals, commit, lines } = booted();

    await signals.posted(SCOPE, '1', ENTRY);
    commit();

    expect(lines).toEqual([
      {
        event: 'finance.ledger_entry',
        businessId: '9',
        entryId: '1',
        type: 'stock-purchase',
        walletId: '7',
        amount: -9_000,
        currency: 'DZD',
        storeId: '5',
      },
    ]);
  });

  it.each(['salary', 'salary-correction'] as const)('log a %s without its amount', async (type) => {
    const { signals, commit, added, lines } = booted();

    await signals.posted(SCOPE, '1', {
      ...{ walletId: '7', type, amount: -31_337, currency: 'DZD', occurredAt: new Date(0), groupId: '61' },
    });
    commit();

    expect(lines).toEqual([
      { event: 'finance.ledger_entry', businessId: '9', entryId: '1', type, walletId: '7', groupId: '61' },
    ]);
    expect(JSON.stringify([added, lines])).not.toContain('31337');
  });

  it('warn of an overdrawn wallet with ids alone', () => {
    const { signals, lines } = booted();

    signals.overdrawn({ businessId: '9', walletId: '7', operationId: '1' });

    expect(lines).toEqual([{ event: 'finance.wallet.overdrawn', businessId: '9', walletId: '7', operationId: '1' }]);
  });

  it('still log when the meter fails', async () => {
    const { bus, commit } = committingBus();
    const { lines } = recordedSignals();
    vi.spyOn(metrics, 'getMeter').mockImplementation(() => {
      throw new Error('meter');
    });
    const signals = new FinanceSignals(bus);
    signals.onApplicationBootstrap();

    await signals.posted(SCOPE, '1', ENTRY);
    commit();

    expect(lines).toHaveLength(1);
  });
});
