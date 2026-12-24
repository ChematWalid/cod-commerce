import { defaultParseSearch } from '@tanstack/react-router';
import { describe, expect, it } from 'vitest';
import { withExactIds } from '../dashboard/model/exact-ids';

const ID = '261655363533582337';

describe('a plain link with a long id', () => {
  it.each(['returnId', 'orderId', 'exchange', 'duplicate'])('keeps every digit of %s', (key) => {
    // The router alone rounds it, which is what the quoting is for.
    expect(String(defaultParseSearch(`?${key}=${ID}`)[key as never])).not.toBe(ID);
    expect(defaultParseSearch(withExactIds(`?${key}=${ID}`))).toEqual({ [key]: ID });
  });

  it('keeps two ids beside other values', () => {
    expect(defaultParseSearch(withExactIds(`?view=all&a=${ID}&b=${ID}&page=2`))).toEqual({
      view: 'all',
      a: ID,
      b: ID,
      page: 2,
    });
  });

  it.each(['', '?page=2', `?returnId=%22${ID}%22`, `?q=A${ID}`])('leaves %s as it is', (query) => {
    expect(withExactIds(query)).toBe(query);
  });
});
