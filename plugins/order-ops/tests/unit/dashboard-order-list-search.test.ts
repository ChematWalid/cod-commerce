import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ORDER_TAB,
  isNarrowed,
  listParamsOf,
  parseOrderListSearch,
  searchOf,
  withListChange,
  withoutFilters,
} from '../../dashboard/model/order-list-search';

describe('parseOrderListSearch', () => {
  it('reads the deep links of every tab', () => {
    for (const tab of ['all', 'to-confirm', 'callbacks', 'ready'] as const) {
      expect(parseOrderListSearch({ tab })).toEqual({ tab });
    }
  });

  it('reads the typed values the router hands over (numbers, booleans, arrays)', () => {
    const query = parseOrderListSearch({ hasDiscount: true, itemCountMin: 2, statuses: ['pending', 'confirmed'] });

    expect(query).toEqual({ hasDiscount: true, itemCountMin: 2, statuses: ['pending', 'confirmed'] });
  });

  it('falls back to the defaults for an unknown tab, keeping the valid params', () => {
    expect(parseOrderListSearch({ tab: 'nope', q: 'amine' })).toEqual({ q: 'amine' });
  });

  it('drops a param that breaks a rule between fields and keeps the rest', () => {
    const query = parseOrderListSearch({ after: 'a', before: 'b', tab: 'ready' });

    expect(query.tab).toBe('ready');
    expect(query.after).toBe('a');
    expect(query.before).toBeUndefined();
  });

  it('answers the defaults for nothing, and for junk that is no text', () => {
    expect(parseOrderListSearch({})).toEqual({});
    expect(parseOrderListSearch({ q: { deep: 1 }, tab: null })).toEqual({});
  });
});

describe('the list URL', () => {
  it('sends the default tab to the API when the URL names none', () => {
    expect(listParamsOf({})).toEqual({ tab: DEFAULT_ORDER_TAB });
  });

  it('serialises lists with commas and drops empty values', () => {
    const params = listParamsOf({ tab: 'all', statuses: ['pending', 'confirmed'], q: 'x', hasDiscount: false });

    expect(params).toEqual({ tab: 'all', statuses: 'pending,confirmed', q: 'x', hasDiscount: 'false' });
  });

  it('keeps the URL clean: the default tab is not written', () => {
    expect(searchOf({ tab: DEFAULT_ORDER_TAB })).toEqual({});
    expect(searchOf({ tab: 'all', q: 'x' })).toEqual({ tab: 'all', q: 'x' });
  });

  it('round-trips a URL through the schema', () => {
    const query = { tab: 'callbacks', q: 'amine', wilayaCodes: ['16', '31'] } as const;

    expect(parseOrderListSearch(searchOf(query))).toEqual(query);
  });
});

describe('changing the list state', () => {
  it('returns to the first page when a filter or the tab changes', () => {
    const next = withListChange({ tab: 'all', after: 'cursor' }, { q: 'amine' });

    expect(next).toEqual({ tab: 'all', q: 'amine' });
    expect(withListChange({ after: 'cursor' }, { tab: 'ready' })).toEqual({ tab: 'ready' });
  });

  it('keeps the cursor when the change is the page move itself', () => {
    expect(withListChange({ tab: 'all' }, { after: 'cursor' })).toEqual({ tab: 'all', after: 'cursor' });
    expect(withListChange({ after: 'c1' }, { before: 'c2', after: undefined })).toEqual({ before: 'c2' });
  });

  it('removes a field set to undefined', () => {
    expect(withListChange({ q: 'x', tab: 'all' }, { q: undefined })).toEqual({ tab: 'all' });
  });

  it('clears every filter but the tab', () => {
    expect(withoutFilters({ tab: 'ready', q: 'x', statuses: ['pending'], after: 'c' })).toEqual({ tab: 'ready' });
    expect(withoutFilters({ q: 'x' })).toEqual({});
  });

  it('tells a narrowed list from a plain tab', () => {
    expect(isNarrowed({ tab: 'all', after: 'c', limit: 20 })).toBe(false);
    expect(isNarrowed({ q: 'x' })).toBe(true);
    expect(isNarrowed({ datePreset: '7d' })).toBe(true);
  });
});
