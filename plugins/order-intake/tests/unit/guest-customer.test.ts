import { describe, expect, it } from 'vitest';
import { guestCustomerEmail } from '../../infrastructure/vendure/guest-customer';

const PHONE = '+213555000001';

describe('guestCustomerEmail (D3408)', () => {
  it('guest email is business scoped and hides the phone', () => {
    // Act
    const inSeven = guestCustomerEmail(PHONE, '7');
    const inNine = guestCustomerEmail(PHONE, '9');

    // Assert
    expect(inSeven).not.toBe(inNine);
    expect(inSeven).not.toContain('555');
    expect(inNine).not.toContain('555');
    expect(inSeven).toMatch(/^[0-9a-f]{16}\.7@buyers\.invalid$/);
  });

  it('gives one phone the same email in one business every time', () => {
    // Act
    const first = guestCustomerEmail(PHONE, '7');
    const again = guestCustomerEmail(PHONE, '7');

    // Assert
    expect(again).toBe(first);
  });
});
