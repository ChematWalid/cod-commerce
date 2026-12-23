import { describe, expect, it } from 'vitest';
import {
  apiParamsOf,
  isNarrowed,
  parseTrackingSearch,
  searchOf,
  withChange,
  withoutFilters,
} from '../../dashboard/model/tracking-search';

describe('the tracking page URL state', () => {
  it('reads a deep link whose numbers the router already turned into numbers', () => {
    const raw = { view: 'all', late: 1, payout: 'paid', carrier: 7, dateFrom: '2026-12-01', orderId: 42 };

    expect(parseTrackingSearch(raw)).toEqual({
      view: 'all',
      late: true,
      payout: 'paid',
      carrier: '7',
      dateFrom: '2026-12-01',
      orderId: '42',
    });
  });

  it('drops each value it cannot read and keeps the rest', () => {
    const raw = { view: 'nope', payout: 'x', dateTo: '12/01', q: 'amina', carrier: '', late: 'no' };

    expect(parseTrackingSearch(raw)).toEqual({ q: 'amina' });
  });

  it('keeps the plain page a plain URL', () => {
    expect(searchOf({ view: 'active' })).toEqual({});
    expect(searchOf({ view: 'all', late: true })).toEqual({ view: 'all', late: '1' });
  });

  it("asks the API with the dispatch dates, the default view and the store's rows", () => {
    const params = apiParamsOf({ dateFrom: '2026-12-01', dateTo: '2026-12-02', orderId: '9' }, '3');

    expect(params).toEqual({
      view: 'active',
      dispatchedFrom: '2026-12-01',
      dispatchedTo: '2026-12-02',
      storeIds: '3',
    });
  });

  it('returns to the first page on a filter change, but not when a parcel is opened or the page moves', () => {
    const paged = { after: 'c1', q: 'a' };

    expect(withChange(paged, { late: true })).toEqual({ q: 'a', late: true });
    expect(withChange(paged, { orderId: '5' })).toEqual({ ...paged, orderId: '5' });
    expect(withChange(paged, { before: 'c0', after: undefined })).toEqual({ q: 'a', before: 'c0' });
  });

  it('counts filters, not the tab, the page or the open parcel, as narrowing', () => {
    expect(isNarrowed({ view: 'all', after: 'c', orderId: '1' })).toBe(false);
    expect(isNarrowed({ late: true })).toBe(true);
    expect(withoutFilters({ view: 'all', late: true, q: 'a', after: 'c' })).toEqual({ view: 'all' });
  });
});
