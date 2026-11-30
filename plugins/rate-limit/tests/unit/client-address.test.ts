import { describe, expect, it } from 'vitest';
import { canonicalClientAddress } from '../../api/client-address';

describe('canonicalClientAddress', () => {
  it.each([
    ['203.0.113.5', '203.0.113.5'],
    [' 203.0.113.5 ', '203.0.113.5'],
    ['::ffff:203.0.113.5', '203.0.113.5'],
    ['2001:db8:1:2:aaaa:bbbb:cccc:dddd', '2001:db8:1:2::/64'],
    ['2001:DB8:1:2::7', '2001:db8:1:2::/64'],
    ['2001:0db8:0001:0000:0000:0000:0000:0001', '2001:db8:1:0::/64'],
    ['::', '0:0:0:0::/64'],
    ['::1', '0:0:0:0::/64'],
    ['2001:db8::', '2001:db8:0:0::/64'],
    ['fe80::1%eth0', 'fe80:0:0:0::/64'],
    ['fe80::1%en-0.1', 'fe80:0:0:0::/64'],
    ['::ffff:203.0.113.5%eth0', '203.0.113.5'],
    ['1::2:3:4:5:6:7', '1:0:2:3::/64'],
    ['::FFFF:203.0.113.5', '203.0.113.5'],
    ['::ffff:cb00:7105', '203.0.113.5'],
    ['0:0:0:0:0:ffff:203.0.113.5', '203.0.113.5'],
    ['64:ff9b::192.0.2.33', '64:ff9b:0:0::/64'],
    ['::192.0.2.33', '0:0:0:0::/64'],
    ['2001:db8:1:2:3:4:192.0.2.33', '2001:db8:1:2::/64'],
  ])('keys %s as %s', (address, expected) => {
    // Act
    const key = canonicalClientAddress(address);

    // Assert
    expect(key).toBe(expected);
  });

  it.each(['64:ff9b::192.0.2.33', '64:ff9b::192.0.2.33%eth0'])('keys the NAT64 address %s by its /64', (address) => {
    // Act
    const key = canonicalClientAddress(address);

    // Assert
    expect(key).toBe('64:ff9b:0:0::/64');
  });

  it.each(['', 'not-an-ip', '203.0.113', '2001:db8::/64', '01.2.3.4', '2001:db8:::1', '1:2:3:4:5:6:7:8:9'])(
    'answers null for %j, which is not an address',
    (value) => {
      // Act
      const key = canonicalClientAddress(value);

      // Assert
      expect(key).toBeNull();
    },
  );
});
