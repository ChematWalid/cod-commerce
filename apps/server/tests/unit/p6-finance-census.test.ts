import { FinancePlugin } from '@cod/plugin-finance';
import { vendurePermissionName } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { sweptKey } from '../isolation/carriers-sweep';
import { FINANCE_SWEEP } from '../isolation/finance-operations';
import { FINANCE_TABLE_COUNTS } from '../isolation/finance-tables';
import { declaredPermissionsOf, declaredRoutesOf, tablesOf } from '../isolation/plugin-census';

const NAMING_A_WALLET = [
  'finance.wallets.view',
  'finance.wallets.manage',
  'finance.wallets.correct',
  'finance.entries.record',
  'finance.transfers.record',
  'finance.collections.record',
  'finance.carrier-charges.pay',
  'finance.refunds.record',
  'finance.compensations.record',
] as const;

const DECLARED_KEYS = {
  'GET /finance/wallets': NAMING_A_WALLET,
  'POST /finance/wallets': ['finance.wallets.manage'],
  'PATCH /finance/wallets/:id': ['finance.wallets.manage'],
  'POST /finance/wallets/:id/balance': ['finance.wallets.correct'],
  'POST /finance/movements': ['finance.entries.record', 'finance.wallets.correct'],
  'POST /finance/transfers': ['finance.transfers.record'],
  'GET /finance/transactions': ['finance.wallets.view'],
} as const;

describe('the finance isolation tables', () => {
  it('counts every table the finance plugin registers', () => {
    expect(Object.keys(FINANCE_TABLE_COUNTS).sort()).toEqual(tablesOf(FinancePlugin).sort());
  });
});

describe('the finance isolation sweep', () => {
  it('has one entry for every REST route the plugin declares', () => {
    expect(FINANCE_SWEEP.map(sweptKey).sort()).toEqual(declaredRoutesOf(FinancePlugin).sort());
  });

  it('gives every route that writes or names a wallet a foreign probe', () => {
    const unprobed = FINANCE_SWEEP.filter(({ foreign }) => foreign.length === 0);

    expect(unprobed.map(sweptKey)).toEqual(['GET /finance/wallets']);
  });
});

describe('the keys of the finance routes', () => {
  it('are declared on every route, a list of keys only where the answer or the body decides', () => {
    const expected = Object.entries(DECLARED_KEYS).map(([route, keys]) => [route, keys.map(vendurePermissionName)]);

    expect(declaredPermissionsOf(FinancePlugin)).toEqual(Object.fromEntries(expected));
  });
});
