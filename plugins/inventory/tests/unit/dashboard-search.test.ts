import { describe, expect, it } from 'vitest';
import * as movements from '../../dashboard/model/movements-search';
import * as stock from '../../dashboard/model/stock-search';
import { paramsOf, withChange } from '../../dashboard/model/url-state';

describe('the address of the stock page', () => {
  it('reads a shared link, numbers included, and drops what it cannot read', () => {
    const raw = { q: 42, status: 'low', stores: 'all', cursor: 7, panel: 'sheet', view: 'x' };

    expect(stock.parseStockSearch(raw)).toEqual({
      q: '42',
      status: 'low',
      stores: 'all',
      cursor: '7',
      panel: 'sheet',
    });
    expect(stock.parseStockSearch({ status: 'nope', cursor: 'abc', panel: 'x', q: '  ' })).toEqual({});
  });

  it('asks the API for the filters and the stores, never for what only the page knows', () => {
    const params = stock.stockParamsOf({ q: 'cap', status: 'out', stores: 'all', panel: 'add' }, '1,2');

    expect(params).toEqual({ q: 'cap', status: 'out', storeIds: '1,2' });
  });

  it('goes back to the first page on a new filter, and stays on it when a panel opens', () => {
    const paged = { cursor: '9' };

    expect(withChange<stock.StockSearch>(paged, { status: 'low' })).toEqual({ status: 'low' });
    expect(withChange<stock.StockSearch>(paged, { panel: 'add' })).toEqual({ cursor: '9', panel: 'add' });
  });

  it('is narrowed by a search or a status, not by the stores shown, which clearing keeps', () => {
    expect(stock.isNarrowed({ stores: 'all', cursor: '9' })).toBe(false);
    expect(stock.isNarrowed({ q: 'cap' })).toBe(true);
    const shown: stock.StockSearch = { q: 'cap', status: 'low', stores: 'all', cursor: '9' };
    expect(paramsOf(withChange(shown, stock.NO_FILTERS))).toEqual({ stores: 'all' });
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
    const search = { reason: 'received', stores: 'all', cursor: 'c' } as const;

    expect(movements.movementsParamsOf(search, '3')).toEqual({ reasons: 'received', cursor: 'c', storeIds: '3' });
  });

  it('is narrowed by any filter, not by the page or the stores', () => {
    expect(movements.isNarrowed({ stores: 'all', cursor: 'c' })).toBe(false);
    expect(movements.isNarrowed({ variantId: '4' })).toBe(true);
    const shown: movements.MovementsSearch = { variantId: '4', reason: 'damaged', stores: 'all', cursor: 'c' };
    expect(paramsOf(withChange(shown, movements.NO_FILTERS))).toEqual({ stores: 'all' });
  });
});
