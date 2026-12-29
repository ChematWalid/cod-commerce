import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { type Attributes, type Meter, metrics } from '@opentelemetry/api';
import { type EventBus, Logger, type RequestContext, type VendureEvent } from '@vendure/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LedgerEntry } from '../../domain/wallets/ledger-types';
import { FinanceSignals } from '../../infrastructure/finance.signals';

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
  const pending: VendureEvent[] = [];
  let deliver: (event: VendureEvent) => void = () => undefined;
  const bus = {
    ofType: () => ({
      subscribe: (handle: (event: VendureEvent) => void) => {
        deliver = handle;
      },
    }),
    publish: (event: VendureEvent) => {
      pending.push(event);
      return Promise.resolve();
    },
  } as unknown as EventBus;
  const signals = new FinanceSignals(bus);
  signals.onApplicationBootstrap();
  const commit = () => {
    pending.forEach(deliver);
  };
  return { signals, commit };
}

const added: [string, number, Attributes][] = [];
const lines: Record<string, unknown>[] = [];

beforeEach(() => {
  added.length = 0;
  lines.length = 0;
  const createCounter = (name: string) => ({
    add: (value: number, on: Attributes) => added.push([name, value, on]),
  });
  vi.spyOn(metrics, 'getMeter').mockReturnValue({ createCounter } as unknown as Meter);
  vi.spyOn(Logger, 'info').mockImplementation((line) => {
    lines.push(JSON.parse(line) as Record<string, unknown>);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('finance signals', () => {
  it('count a ledger entry once by its type alone, only after the commit', async () => {
    const { signals, commit } = booted();

    await signals.posted(SCOPE, '1', ENTRY);
    expect(added).toEqual([]);
    commit();

    expect(added).toEqual([['finance_ledger_entries_total', 1, { type: 'stock-purchase' }]]);
  });

  it('log ids, the type and the amount, never a name or a note', async () => {
    const { signals, commit } = booted();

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

  it('warn of an overdrawn wallet with ids alone', () => {
    const warned = vi.spyOn(Logger, 'warn').mockReturnValue(undefined);

    booted().signals.overdrawn({ businessId: '9', walletId: '7', operationId: '1' });

    expect(warned.mock.calls.map(([line]) => JSON.parse(line) as unknown)).toEqual([
      { event: 'finance.wallet.overdrawn', businessId: '9', walletId: '7', operationId: '1' },
    ]);
  });

  it('still log when the meter fails', async () => {
    vi.spyOn(metrics, 'getMeter').mockImplementation(() => {
      throw new Error('meter');
    });
    const { signals, commit } = booted();

    await signals.posted(SCOPE, '1', ENTRY);
    commit();

    expect(lines).toHaveLength(1);
  });
});
