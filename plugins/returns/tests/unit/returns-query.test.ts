import { RETURN_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { listQueryOf, scanCodeOf } from '../../api/returns-query';

describe('the returns query string', () => {
  it('lists both open and processed, newest first, when it says nothing', () => {
    const { search, window } = listQueryOf({});

    expect(search).toEqual({ states: ['open', 'processed'], sort: 'newest' });
    expect(window).toEqual({ limit: 20 });
  });

  it('reads the view, the filters and whole business days', () => {
    const { search, window } = listQueryOf({
      view: 'processed',
      sort: 'oldest',
      q: ' amine ',
      storeIds: '5',
      wilayaCodes: '9,16',
      productId: '3',
      openedFrom: '2026-12-20',
      openedTo: '2026-12-20',
      limit: '2',
      after: 'abc',
    });

    expect(search).toEqual({
      states: ['processed'],
      sort: 'oldest',
      q: 'amine',
      storeIds: ['5'],
      wilayaCodes: ['09', '16'],
      productId: '3',
      openedFrom: new Date('2026-12-19T23:00:00Z'),
      openedBefore: new Date('2026-12-20T23:00:00Z'),
    });
    expect(window).toEqual({ limit: 2, after: 'abc' });
  });

  it.each([
    { view: 'planned' },
    { sort: 'x' },
    { openedFrom: 'today' },
    { limit: '0' },
    { after: 'a', before: 'b' },
    { openedFrom: '2026-12-21', openedTo: '2026-12-20' },
  ])('refuses %o', (query) => {
    expect(() => listQueryOf(query)).toThrow(C.INVALID_INPUT);
  });

  it('trims a scanned code and refuses an empty one', () => {
    expect(scanCodeOf({ code: '  ab-1\n' })).toBe('ab-1');
    expect(() => scanCodeOf({ code: '   ' })).toThrow(C.INVALID_INPUT);
    expect(() => scanCodeOf({})).toThrow(C.INVALID_INPUT);
  });
});
