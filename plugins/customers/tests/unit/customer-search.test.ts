import { describe, expect, it } from 'vitest';
import { isPhoneText } from '../../domain/customer-record';

describe('a search that is only a phone (kept out of URLs)', () => {
  it.each(['0661', '+213 555 12', '(0661) 20-30.41'])('reads %s as a phone', (search) => {
    expect(isPhoneText(search)).toBe(true);
  });

  it.each([undefined, '', 'Sara', 'Store 2', '2 rue Didouche'])('reads %s as no phone', (search) => {
    expect(isPhoneText(search)).toBe(false);
  });
});
