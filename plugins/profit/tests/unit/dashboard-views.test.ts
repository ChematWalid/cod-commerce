import { PROFIT_SORTS, type ProductProfitView } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { reportAccessOf } from '../../dashboard/model/access';
import {
  isAnyPartIncomplete,
  isAnyProductIncomplete,
  knownProductOf,
  listedAdsOf,
  listedProductsOf,
} from '../../dashboard/model/view-rows';
import {
  linkTo,
  parseProductSearch,
  parseProductsSearch,
  productsParamsOf,
  sortChosen,
  sortsFor,
  wilayasParamsOf,
} from '../../dashboard/model/view-search';

const RANGE = { from: '2026-12-01', to: '2026-12-31' };
const SEES = reportAccessOf(new Set(['inventory.buy-prices']));
const BLIND = reportAccessOf(new Set(['finance.profit.view']));
const LONG_ID = '2616000000000000001';

const product = (productId: string | null, more: Partial<ProductProfitView> = {}): ProductProfitView => ({
  ...{ productId, name: productId === null ? null : 'Shirt', delivered: 0, deliveryRate: null, collected: 0 },
  ...more,
});

describe('what the address of a view may ask', () => {
  it('is everything, for who may see buy prices', () => {
    const search = parseProductsSearch({ view: 'losing', spread: 'true', sort: 'profit' });

    expect(productsParamsOf(search, RANGE, SEES)).toEqual({ ...RANGE, view: 'losing', spread: 'true', sort: 'profit' });
    expect(wilayasParamsOf({ sort: 'profit' }, RANGE, SEES)).toEqual({ ...RANGE, sort: 'profit' });
    expect(sortsFor(SEES)).toEqual(PROFIT_SORTS);
  });

  it('is nothing that tells a profit for who may not, whatever the address says', () => {
    const search = parseProductsSearch({ view: 'losing', spread: 'true', sort: 'profit' });

    expect(productsParamsOf(search, RANGE, BLIND)).toEqual({ ...RANGE, sort: 'collected' });
    expect(wilayasParamsOf({ sort: 'profit' }, RANGE, BLIND)).toEqual({ ...RANGE, sort: 'collected' });
    expect(sortsFor(BLIND)).toEqual(['collected', 'lowest-rate']);
    expect(sortChosen({ sort: 'lowest-rate' }, BLIND)).toBe('lowest-rate');
  });

  it('forgets what it does not know', () => {
    expect(parseProductsSearch({ view: 'all', spread: 'false', sort: 'name', product: '3' })).toEqual({});
    expect(parseProductSearch({ product: 'shirt', sort: 'collected' })).toEqual({ sort: 'collected' });
    expect(parseProductSearch({ product: LONG_ID })).toEqual({ product: LONG_ID });
  });
});

describe('the way from one page to the next', () => {
  it('keeps the days and the store, and leaves the order of the list behind', () => {
    const search = parseProductsSearch({ days: 'custom', ...RANGE, store: '12', sort: 'profit', view: 'losing' });

    expect(linkTo('wilayas', search, LONG_ID)).toEqual({
      to: '/finance/wilayas',
      search: { days: 'custom', ...RANGE, store: '12', product: LONG_ID },
    });
    expect(linkTo('ads', { days: 'today' })).toEqual({ to: '/finance/ads', search: { days: 'today' } });
  });
});

describe('the rows of a view', () => {
  it('open the pages of a product that still has a name, and of no other', () => {
    expect([product('3'), product('3', { name: null }), product(null)].map(knownProductOf)).toEqual([
      { id: '3', name: 'Shirt' },
      undefined,
      undefined,
    ]);
  });

  it('each have an id of their own, also without a product or an ad', () => {
    const sold = { orders: 1, delivered: 0, deliveryRate: null, collected: 0, campaign: null };
    const ads = listedAdsOf([null, 'no-ad', 'ad-1'].map((adId) => ({ ...sold, adId })));

    expect(listedProductsOf([product('3'), product(null)]).map(({ id }) => id)).toEqual(['3', 'unknown']);
    expect(new Set(ads.map(({ id }) => id)).size).toBe(3);
  });

  it('say that a buy price is missing when any product, or what is tied to none, lacks one', () => {
    const page = (incomplete: boolean, isTiedIncomplete: boolean) => ({
      ...{ rows: [product('3', { incomplete: false }), product('4', { incomplete })], nextCursor: null },
      tiedToNoProduct: { collected: 0, incomplete: isTiedIncomplete },
    });

    expect(
      [page(false, false), page(true, false), page(false, true)].map((one) => isAnyProductIncomplete([one])),
    ).toEqual([false, true, true]);
    expect(isAnyProductIncomplete([])).toBe(false);
  });

  it('say so when any wilaya or ad of a product, or what no order of it cost, lacks one', () => {
    const view = (incomplete: boolean, isRestIncomplete: boolean) => ({
      rows: [{ incomplete }],
      withoutOrder: { profit: 0, incomplete: isRestIncomplete },
    });

    expect([view(false, false), view(true, false), view(false, true)].map(isAnyPartIncomplete)).toEqual([
      ...[false, true, true],
    ]);
    expect(isAnyPartIncomplete({ rows: [{}] })).toBe(false);
  });
});
