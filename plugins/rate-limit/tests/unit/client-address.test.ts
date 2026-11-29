import { describe, expect, it } from 'vitest';
import { canonicalClientAddress } from '../../api/client-address';

describe('canonicalClientAddress', () => {
  it.each([
    ['203.0.113.5', '203.0.113.5'],
    [' 203.0.113.5 ', '203.0.113.5'],
    ['::ffff:203.0.113.5', '203.0.113.5'],
    ['2001:db8:1:2:aaaa:bbbb:cccc:dddd', '2001:db8:1:2::/64'],
    ['2001:DB8:1:2::7', '2001:db8:1:2::/64'],
  ])('keys %s as %s', (address, expected) => {
    // Act
    const key = canonicalClientAddress(address);

    // Assert
    expect(key).toBe(expected);
  });

  it.each(['', 'not-an-ip', '203.0.113', '2001:db8::/64'])('answers null for %j, which is not an address', (value) => {
    // Act
    const key = canonicalClientAddress(value);

    // Assert
    expect(key).toBeNull();
  });
});
