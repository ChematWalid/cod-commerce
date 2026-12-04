import { describe, expect, it } from 'vitest';
import { discardAndBlockBodySchema, heldListQuerySchema, SPAM_PAGE_DEFAULT, SPAM_PAGE_MAX } from '../../src';

const DEVICE_KEY = '3f1c2a4e-8b7d-4c6e-9f00-1a2b3c4d5e6f';

describe('held list query (#491: filters on the server)', () => {
  it('reads a query string: limit as a number, the default page when none', () => {
    // Act
    const asked = heldListQuerySchema.parse({ limit: '20', reason: 'JUNK_PHONE', search: ' Zahra ' });
    const none = heldListQuerySchema.parse({});

    // Assert
    expect(asked).toEqual({ limit: 20, reason: 'JUNK_PHONE', search: 'Zahra' });
    expect(none).toEqual({ limit: SPAM_PAGE_DEFAULT });
  });

  it('refuses an unknown key, a page past the maximum, a malformed device, store or reason', () => {
    for (const query of [
      { status: 'held' },
      { limit: String(SPAM_PAGE_MAX + 1) },
      { limit: 'abc' },
      { deviceKey: 'not-a-uuid' },
      { storeId: '1.5' },
      { reason: 'SPAM' },
      { after: '-1' },
    ]) {
      expect(heldListQuerySchema.safeParse(query).success).toBe(false);
    }
  });
});

describe('discard and block body', () => {
  it('blocks for fake orders unless a reason is given', () => {
    expect(discardAndBlockBodySchema.parse({ deviceKey: DEVICE_KEY })).toEqual({
      deviceKey: DEVICE_KEY,
      reason: 'fake_orders',
    });
    expect(discardAndBlockBodySchema.safeParse({ deviceKey: DEVICE_KEY, reason: 'spam' }).success).toBe(false);
  });
});
