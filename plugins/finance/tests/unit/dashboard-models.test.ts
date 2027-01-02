import { describe, expect, it } from 'vitest';
import { FINANCE_KEYS as K } from '../../dashboard/constants';
import { accessOf, FINANCE_TABS, tabShown, tabsFor } from '../../dashboard/model/access';
import { amountTextOf, signOf, sizeOf, typedAmountOf } from '../../dashboard/model/amount';
import { isNarrowed, ledgerParamsOf, parseFinanceSearch } from '../../dashboard/model/finance-search';

const holding = (...keys: string[]) => accessOf(new Set(keys));

describe('an amount as it is typed', () => {
  it.each([
    ['12 500', 'DZD', 12_500],
    ['١٢٥٠٠', 'DZD', 12_500],
    ['12.5', 'USD', 1_250],
    ['12,05', 'EUR', 1_205],
    ['0', 'DZD', 0],
    ['', 'DZD', null],
    ['12.5', 'DZD', undefined],
    ['12.505', 'USD', undefined],
    ['-5', 'DZD', undefined],
    ['1000000000001', 'DZD', undefined],
  ] as const)('reads %j in %s as %j', (text, currency, amount) => {
    expect(typedAmountOf(text, currency)).toBe(amount);
  });

  it.each([
    [5, 'USD', '0.05'],
    [1_250, 'EUR', '12.50'],
    [12_500, 'DZD', '12500'],
  ] as const)('writes %j in %s back as it would be typed', (amount, currency, text) => {
    expect(amountTextOf(amount, currency)).toBe(text);
    expect(typedAmountOf(text, currency)).toBe(amount);
  });
});

describe('an amount as it is shown', () => {
  it('never carries a minus: its sign is told apart, for words', () => {
    expect(sizeOf('-350', 'DZD', 'en')).toBe(sizeOf('350', 'DZD', 'en'));
    expect(sizeOf(-5, 'USD', 'en')).toBe('0.05 USD');
    expect(['-350', '0', 12].map(signOf)).toEqual(['minus', 'none', 'plus']);
  });
});

describe('what a member may open', () => {
  it('asks each tab for its own key', () => {
    const open = [
      holding(K.viewCarrierCash),
      holding(K.viewRefunds),
      holding(K.recordEntries),
      holding(K.recordCollections),
    ].map(tabsFor);

    expect(open).toEqual([['carrier-cash', 'lost-parcels'], ['to-give-back'], ['wallets'], []]);
  });

  it('shows balances only to who may also see buy prices, and the forecast only with expenses too', () => {
    const { seesBalances, setsBalances, archivesWallets } = holding(K.viewWallets, K.correctWallets, K.manageWallets);

    expect([seesBalances, setsBalances, archivesWallets]).toEqual([false, false, false]);
    expect(holding(K.viewWallets, K.viewBuyPrices)).toMatchObject({ seesBalances: true, seesOutlook: false });
    expect(holding(K.viewWallets, K.viewBuyPrices, K.viewExpenses).seesOutlook).toBe(true);
  });

  it('opens no write without the view it needs', () => {
    const writes = holding(K.recordCollections, K.payCharges, K.recordRefunds, K.recordCompensations);

    expect(Object.values(writes)).not.toContain(true);
  });

  it('shows the tab asked for when it is open, else the first', () => {
    expect(tabShown(FINANCE_TABS, 'lost-parcels')).toBe('lost-parcels');
    expect(tabShown(['to-give-back'], 'wallets')).toBe('to-give-back');
    expect(tabShown([], 'wallets')).toBeUndefined();
  });
});

describe('the state kept in the URL', () => {
  it('reads what it knows and drops the rest', () => {
    const raw = { tab: 'carrier-cash', days: 30, wallet: 'x', type: 'spend', from: '2026-13', carrier: '12', more: 1 };

    expect(parseFinanceSearch(raw)).toEqual({ tab: 'carrier-cash', days: '30', type: 'spend', carrier: '12' });
  });

  it('asks the ledger for the filters alone', () => {
    const search = { tab: 'wallets', wallet: '7', type: 'spend', direction: 'out' } as const;

    expect(ledgerParamsOf(search)).toEqual({ walletIds: '7', types: 'spend', direction: 'out' });
    expect([isNarrowed(search), isNarrowed({ tab: 'wallets', days: '30' })]).toEqual([true, false]);
  });
});

it('opens one lost parcel from its address, by its id alone', () => {
  expect(parseFinanceSearch({ tab: 'lost-parcels', parcel: 71 })).toEqual({ tab: 'lost-parcels', parcel: '71' });
  expect(parseFinanceSearch({ parcel: 'x' })).toEqual({});
});
