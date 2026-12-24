import { describe, expect, it } from 'vitest';
import { canStartAPhone } from '../../src/spam/rules/values';

describe('phone prefixes a rule may watch (issue 576)', () => {
  it.each(['0661', '0555', '+213', '+2137', '2135', '0021', '002136'])('takes %s', (prefix) => {
    expect(canStartAPhone(prefix)).toBe(true);
  });

  it.each(['+0555', '0033', '0000', '1111', '5551', '2130', '+2134'])(
    'refuses %s, which no mobile number starts with in any spelling',
    (prefix) => {
      expect(canStartAPhone(prefix)).toBe(false);
    },
  );
});
