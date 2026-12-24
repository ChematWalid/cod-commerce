import { defaultParseSearch } from '@tanstack/react-router';
import { describe, expect, it } from 'vitest';
import {
  apiParamsOf,
  isNarrowed,
  parseReturnsSearch,
  searchOf,
  withChange,
  withExactReturnId,
  withoutFilters,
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

describe('a plain link to one return', () => {
  const id = '261655363533582337';
  const read = (query: string) => parseReturnsSearch(defaultParseSearch(query)).returnId;

  it('keeps every digit of a long id once quoted for the router', () => {
    // The router alone rounds it, which is what the quoting is for.
    expect(read(`?returnId=${id}`)).not.toBe(id);
    expect(read(withExactReturnId(`?returnId=${id}`))).toBe(id);
    expect(read(withExactReturnId(`?view=all&returnId=${id}&sort=oldest`))).toBe(id);
  });

  it('leaves a query the router wrote as it is', () => {
    const written = `?returnId=%22${id}%22`;

    expect(withExactReturnId(written)).toBe(written);
  });
});
