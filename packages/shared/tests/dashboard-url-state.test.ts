import { describe, expect, it } from 'vitest';
import { readUrlState, urlDay, urlOneOf, urlParamsOf } from '../src/dashboard/url-state';

const READERS = { tab: urlOneOf(['a', 'b'] as const), from: urlDay };

describe('a page state in the address', () => {
  it('reads what its readers know and drops the rest', () => {
    expect(readUrlState(READERS, { tab: 'b', from: '2027-01-01', other: 'x' })).toEqual({
      tab: 'b',
      from: '2027-01-01',
    });
    expect(readUrlState(READERS, { tab: 'c', from: 'soon' })).toEqual({});
  });

  it('writes only the parts that hold text', () => {
    expect(urlParamsOf({ tab: 'a', from: undefined, note: '' })).toEqual({ tab: 'a' });
  });
});
