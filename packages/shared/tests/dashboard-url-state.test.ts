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

it('reads true and a number of an address, which the router hands over as no text', () => {
  const readers = { spread: urlOneOf(['true'] as const), due: urlOneOf(['7'] as const) };
  expect(readUrlState(readers, { spread: true, due: 7 })).toEqual({ spread: 'true', due: '7' });
});
