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
  'GET /finance/carriers/:agentId/charges': ['finance.carrier-cash.view'],
  'POST /finance/carriers/:agentId/charges/payments': ['finance.carrier-charges.pay'],
  'POST /finance/carriers/:agentId/charges/:entryId/correction': ['finance.carrier-balance.correct'],
  'POST /finance/carriers/:agentId/charges/:entryId/undo': ['finance.collections.undo'],
  'GET /finance/cashout/delivery/summary': ['finance.carrier-cash.view'],
  'GET /finance/cashout/delivery/:agentId/orders': ['finance.carrier-cash.view'],
  'GET /finance/cashout/delivery/payouts': ['finance.carrier-cash.view'],
  'POST /finance/cashout/delivery': ['finance.collections.record'],
  'POST /finance/cashout/delivery/preview': ['finance.collections.record', 'finance.carrier-balance.correct'],
  'POST /finance/cashout/delivery/opening-balance': ['finance.carrier-balance.correct'],
  'POST /finance/cashout/delivery/:collectionId/undo': ['finance.collections.undo'],
  'GET /finance/refunds': ['finance.refunds.view'],
  'POST /finance/refunds/:id/entries': ['finance.refunds.record', 'finance.refunds.correct'],
  'GET /finance/compensations': ['finance.carrier-cash.view'],
  'POST /finance/compensations/:id/entries': ['finance.compensations.record', 'finance.compensations.correct'],
  'GET /finance/money-map': ['finance.carrier-cash.view', 'inventory.buy-prices'],
  'GET /finance/outlook': ['finance.wallets.view'],
  'GET /finance/settings': ['finance.carrier-cash.view'],
  'PUT /finance/settings': ['finance.settings.edit'],
  'PUT /finance/health/fixed-costs': ['finance.expenses.add'],
  'GET /finance/cost-products': [
    'finance.expenses.add',
    'finance.expenses.correct',
    'finance.ad-spend.record',
    'finance.ad-spend.correct',
  ],
  'GET /expenses': ['finance.expenses.view'],
  'POST /expenses': ['finance.expenses.add'],
  'PATCH /expenses/:id': ['finance.expenses.edit', 'finance.expenses.correct'],
  'POST /expenses/:id/stop': ['finance.expenses.edit', 'finance.expenses.correct'],
  'GET /expenses/entries': ['finance.expenses.view'],
  'POST /expenses/entries/:id/correction': ['finance.expenses.correct'],
  'GET /expenses/salaries': ['team.salaries.view'],
  'POST /expenses/salaries/:id/correction': ['finance.expenses.correct'],
  'GET /finance/ads-spend': ['finance.ad-spend.view'],
  'GET /finance/ads-spend/ads': ['finance.ad-spend.record'],
  'POST /finance/ads-spend': ['finance.ad-spend.record'],
  'POST /finance/ads-spend/:id/correction': ['finance.ad-spend.correct'],
  'GET /finance/exchange-rates': ['finance.ad-spend.view'],
  'POST /finance/exchange-rates': ['finance.exchange-rates.edit', 'finance.exchange-rates.correct'],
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

  it('gives every route that writes or names a row a foreign probe', () => {
    const unprobed = FINANCE_SWEEP.filter(({ foreign }) => foreign.length === 0);

    expect(unprobed.map(sweptKey)).toEqual([
      'GET /finance/wallets',
      'GET /finance/cashout/delivery/summary',
      'GET /finance/cashout/delivery/payouts',
      'GET /finance/refunds',
      'GET /finance/compensations',
      'GET /expenses',
      'GET /expenses/entries',
      'GET /expenses/salaries',
      'GET /finance/ads-spend',
      'GET /finance/exchange-rates',
      'GET /finance/money-map',
      'GET /finance/outlook',
      'GET /finance/settings',
    ]);
  });
});

describe('the keys of the finance routes', () => {
  it('are declared on every route, a list of keys only where the answer or the body decides', () => {
    const expected = Object.entries(DECLARED_KEYS).map(([route, keys]) => [route, keys.map(vendurePermissionName)]);

    expect(declaredPermissionsOf(FinancePlugin)).toEqual(Object.fromEntries(expected));
  });
});
