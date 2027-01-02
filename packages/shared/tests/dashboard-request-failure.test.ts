import { describe, expect, it } from 'vitest';
import { requestFailureOf } from '../src/dashboard/request-failure';

const named = (name: string): Error => Object.assign(new Error('x'), { name });
const answered = (status: number): Error => Object.assign(new Error('x'), { status });

describe('why a request failed', () => {
  it.each([
    ['the network is gone', new TypeError('Failed to fetch'), 'offline'],
    ['no answer came in time', named('TimeoutError'), 'no-answer'],
    ['the store was switched meanwhile', named('StoreSwitchedError'), 'store-switched'],
    ['too many requests were sent', answered(429), 'too-many'],
    ['the member may not', answered(403), 'forbidden'],
    ['the API has its own reason', answered(409), undefined],
    ['what was thrown is no error', 'x', undefined],
  ])('%s', (_case, error, failure) => {
    expect(requestFailureOf(error)).toBe(failure);
  });
});
