import { describe, expect, it } from 'vitest';
import {
  apiParamsOf,
  isNarrowed,
  parseReturnsSearch,
  searchOf,
  withChange,
  withoutFilters,
  draftAfter,
  NO_STORE_POSITION,
  pageStep,
} from '../../dashboard/model/returns-search';

describe('the returns page URL state', () => {
  it('reads a deep link whose numbers the router already turned into numbers', () => {
    const raw = { view: 'processed', q: 12, wilaya: 16, productId: 4, returnId: 42, sort: 'oldest' };

    expect(parseReturnsSearch(raw)).toEqual({
      view: 'processed',
      q: '12',
      wilaya: '16',
      productId: '4',
      returnId: '42',
      sort: 'oldest',
    });
  });

  it('drops each value it cannot read and keeps the rest', () => {
    const raw = { view: 'nope', sort: 'x', dateFrom: '12/01', q: 'amina', returnId: 'abc', wilaya: '' };

    expect(parseReturnsSearch(raw)).toEqual({ q: 'amina' });
  });

  it('keeps the plain page a plain URL', () => {
    expect(searchOf({ view: 'to-process', sort: 'newest' })).toEqual({});
    expect(searchOf({ view: 'all', sort: 'oldest' })).toEqual({ view: 'all', sort: 'oldest' });
  });

  it("asks the API for the tab, the opening days, the wilaya and the store's rows only", () => {
    const params = apiParamsOf({ wilaya: '16', dateFrom: '2026-12-01', dateTo: '2026-12-02', returnId: '9' }, '3');

    expect(params).toEqual({
      view: 'to-process',
      wilayaCodes: '16',
      openedFrom: '2026-12-01',
      openedTo: '2026-12-02',
      storeIds: '3',
    });
  });

  it('returns to the first page on a filter change, but not when a return is opened', () => {
    const paged = { after: 'c1', q: 'a' };

    expect(withChange(paged, { wilaya: '16' })).toEqual({ q: 'a', wilaya: '16' });
    expect(withChange(paged, { returnId: '5' })).toEqual({ ...paged, returnId: '5' });
  });

  it('counts filters, not the tab, the sort or the open return, as narrowing', () => {
    expect(isNarrowed({ view: 'all', sort: 'oldest', after: 'c', returnId: '1' })).toBe(false);
    expect(isNarrowed({ productId: '1' })).toBe(true);
    expect(withoutFilters({ view: 'all', q: 'a', after: 'c' })).toEqual({ view: 'all' });
  });
});

describe('the address after another store is chosen', () => {
  it('keeps the filters and drops the page, the product and the open return', () => {
    const before = { q: 'amina', wilaya: '16', productId: '3', after: 'x', returnId: '9' };

    expect(withChange(before, NO_STORE_POSITION)).toEqual({ q: 'amina', wilaya: '16' });
  });
});

describe('the search box after its own change reaches the URL', () => {
  it('keeps the space just typed, and takes a change made elsewhere', () => {
    expect([draftAfter('Amina ', 'Amina'), draftAfter('Amina', ''), draftAfter('', 'Karim')]).toEqual([
      'Amina ',
      '',
      'Karim',
    ]);
  });
});

describe('a list answer without rows', () => {
  const settled = { count: 0, isFetching: false, isPlaceholder: false };

  it('is empty on the first page, and leads back there from a page past the end', () => {
    expect([pageStep({}, settled), pageStep({ after: 'x' }, settled), pageStep({ before: 'x' }, settled)]).toEqual([
      'empty',
      'first-page',
      'first-page',
    ]);
  });

  it('is not yet called empty while another answer is on its way', () => {
    const onItsWay = [
      pageStep({ after: 'x' }, { ...settled, isFetching: true }),
      pageStep({}, { count: 0, isFetching: true, isPlaceholder: true }),
    ];

    expect(onItsWay).toEqual(['wait', 'wait']);
    expect(pageStep({ after: 'x' }, { ...settled, count: 2 })).toBe('rows');
  });
});
