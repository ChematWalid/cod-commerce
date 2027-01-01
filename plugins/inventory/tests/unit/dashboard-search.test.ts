import { urlParamsOf } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import * as movements from '../../dashboard/model/movements-search';
import * as stock from '../../dashboard/model/stock-search';
import { pageStepOf, withChange } from '../../dashboard/model/url-state';

describe('the address of the stock page', () => {
  it('reads a shared link, numbers included, and drops what it cannot read', () => {
    const raw = { q: 42, status: 'low', stores: 'all', after: 7, panel: 'sheet', view: 'x' };

    expect(stock.parseStockSearch(raw)).toEqual({
      q: '42',
      status: 'low',
      stores: 'all',
      after: '7',
      panel: 'sheet',
    });
    expect(stock.parseStockSearch({ status: 'nope', before: 'abc', panel: 'x', q: '  ' })).toEqual({});
  });

  it('asks the API for the filters and the stores, never for what only the page knows', () => {
    const params = stock.stockParamsOf({ q: 'cap', status: 'out', stores: 'all', panel: 'add' }, '1,2');

    expect(params).toEqual({ q: 'cap', status: 'out', storeIds: '1,2' });
  });

  it('goes back to the first page on a new filter, and stays on it when a panel opens', () => {
    const paged = { before: '9' };

    expect(withChange<stock.StockSearch>(paged, { status: 'low' })).toEqual({ status: 'low' });
    expect(withChange<stock.StockSearch>(paged, { panel: 'add' })).toEqual({ before: '9', panel: 'add' });
  });

  it('is narrowed by a search or a status, not by the stores shown, which clearing keeps', () => {
    expect(stock.isNarrowed({ stores: 'all', after: '9' })).toBe(false);
    expect(stock.isNarrowed({ q: 'cap' })).toBe(true);
    const shown: stock.StockSearch = { q: 'cap', status: 'low', stores: 'all', after: '9' };
    expect(urlParamsOf(withChange(shown, stock.NO_FILTERS))).toEqual({ stores: 'all' });
  });
});

describe('a page of a list', () => {
  const answer = { count: 0, isFetching: false, isPlaceholder: false };

  it.each([
    ['shows its rows', { after: '9' }, { ...answer, count: 2 }, 'rows'],
    ['says it is empty only on the first page', {}, answer, 'empty'],
    ['goes to the first page when its rows are gone', { after: '9' }, answer, 'first-page'],
    ['waits while it is asked again', { before: '9' }, { ...answer, isFetching: true }, 'wait'],
    ['waits while it shows the answer before', {}, { ...answer, isPlaceholder: true }, 'wait'],
  ])('%s', (_case, position, shown, step) => {
    expect(pageStepOf(position, shown)).toBe(step);
  });
});

describe('the address of the movements page', () => {
  it('reads each filter and drops a day or a reason that is none', () => {
    const raw = { reason: 'damaged', direction: 'out', from: '2026-12-01', to: 'soon', variantId: 12, productId: 'x' };

    expect(movements.parseMovementsSearch(raw)).toEqual({
      reason: 'damaged',
      direction: 'out',
      from: '2026-12-01',
      variantId: '12',
    });
  });

  it('names the reason as the API does', () => {
    const search = { reason: 'received', stores: 'all', after: 'c' } as const;

    expect(movements.movementsParamsOf(search, '3')).toEqual({ reasons: 'received', after: 'c', storeIds: '3' });
  });

  it('asks for one location, and clearing forgets it', () => {
    const shown: movements.MovementsSearch = { locationId: '7' };

    expect(movements.movementsParamsOf(shown, '3')).toEqual({ locationId: '7', storeIds: '3' });
    expect(movements.isNarrowed(shown)).toBe(true);
    expect(urlParamsOf(withChange(shown, movements.NO_FILTERS))).toEqual({});
  });

  it('is narrowed by any filter, not by the page or the stores', () => {
    expect(movements.isNarrowed({ stores: 'all', after: 'c' })).toBe(false);
    expect(movements.isNarrowed({ variantId: '4' })).toBe(true);
    const shown: movements.MovementsSearch = { variantId: '4', reason: 'damaged', stores: 'all', after: 'c' };
    expect(urlParamsOf(withChange(shown, movements.NO_FILTERS))).toEqual({ stores: 'all' });
  });
});
