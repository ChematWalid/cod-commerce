import { describe, expect, it } from 'vitest';
import { isPhoneText, searchOf } from '../../domain/customer-record';

describe('a search that is only a phone (kept out of URLs)', () => {
  it.each(['0661', '+213 555 12', '(0661) 20-30.41'])('reads %s as a phone', (search) => {
    expect(isPhoneText(search)).toBe(true);
  });

  it.each([undefined, '', 'Sara', 'Store 2', '2 rue Didouche'])('reads %s as no phone', (search) => {
    expect(isPhoneText(search)).toBe(false);
  });
});

describe('how a search is read', () => {
  it('reads a name that holds a digit as a name, never as the digit of a phone', () => {
    expect(searchOf('Store 2')).toEqual({ phoneDigits: null, nameText: 'Store 2' });
  });

  it('reads phone text as digits without the trunk prefix', () => {
    expect(searchOf('0555 12')).toEqual({ phoneDigits: '55512', nameText: null });
  });
});
