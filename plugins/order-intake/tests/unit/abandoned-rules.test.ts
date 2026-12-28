import type { LineProblem, LineProblemReason } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { AbandonedBodyInvalidError } from '../../domain/abandoned-checkout';
import {
  abandonedCaptureOf,
  abandonedPurgeCutoff,
  abandonedQuoteRequestOf,
  withSellableItems,
} from '../../domain/abandoned-rules';

const DEVICE_ID = '3f2b8c1e-9d4a-4e6b-8a7c-1d2e3f4a5b6c';

const A_CLIENT = { name: 'Amina B.', phone: '0555 12 34 56', provinceCode: '16', townOns: '1601' };

/** A form with a name, phone, wilaya and commune, and one cart line. */
const aBody = (): Record<string, unknown> => ({
  deviceId: DEVICE_ID,
  stopdesk: false,
  orderClient: A_CLIENT,
  orderItems: [{ variantId: '12', quantity: 2 }],
});

const withClient = (patch: Record<string, unknown>): Record<string, unknown> => ({
  ...aBody(),
  orderClient: { ...A_CLIENT, ...patch },
});

describe('abandoned checkout rules (D3422)', () => {
  it('is created only once name, phone, wilaya and commune are present', () => {
    // Arrange
    const missing = [
      withClient({ name: '' }),
      withClient({ phone: '' }),
      withClient({ provinceCode: undefined }),
      withClient({ townOns: undefined }),
    ];

    // Act
    const capture = abandonedCaptureOf(aBody());

    // Assert
    expect(capture).toEqual({
      deviceId: DEVICE_ID,
      phoneE164: '+213555123456',
      customerName: 'Amina B.',
      wilayaCode: '16',
      communeOns: 1601,
      address: null,
      stopdesk: false,
      items: [{ variantId: '12', quantity: 2 }],
      fbp: null,
    });
    for (const body of missing) expect(() => abandonedCaptureOf(body)).toThrow(AbandonedBodyInvalidError);
  });

  it('refuses a send with no cart line or a phone that is not a buyer mobile', () => {
    // Arrange
    const bodies = [{ ...aBody(), orderItems: [] }, withClient({ phone: '12' })];

    // Act
    const outcomes = bodies.map((body) => () => abandonedCaptureOf(body));

    // Assert
    for (const outcome of outcomes) expect(outcome).toThrow(AbandonedBodyInvalidError);
  });

  it('never reads a client total, store or business from the body', () => {
    // Arrange
    const body = {
      ...aBody(),
      total: 1,
      storeId: '9',
      businessId: '9',
      orderItems: [{ variantId: '12', quantity: 1, unitPrice: 1 }],
    };

    // Act
    const capture = abandonedCaptureOf(body);

    // Assert
    expect(capture).not.toHaveProperty('total');
    expect(capture).not.toHaveProperty('storeId');
    expect(capture.items).toEqual([{ variantId: '12', quantity: 1 }]);
  });

  it('refuses a commune code past the stored integer range instead of failing the insert', () => {
    // Act
    const outcome = () => abandonedCaptureOf(withClient({ townOns: '99999999999' }));

    // Assert
    expect(outcome).toThrow(AbandonedBodyInvalidError);
  });

  it('purges rows last written more than 90 days ago', () => {
    // Arrange
    const now = new Date('2026-11-29T03:45:00Z');

    // Act
    const cutoff = abandonedPurgeCutoff(now);

    // Assert
    expect(cutoff.toISOString()).toBe('2026-08-31T03:45:00.000Z');
  });
});

describe('abandoned items the signed store sells (#340)', () => {
  const twoLines = () =>
    abandonedCaptureOf({
      ...aBody(),
      orderItems: [
        { variantId: '12', quantity: 2 },
        { variantId: '99', quantity: 1 },
      ],
    });

  const refusing = (variantId: string, ...reasons: LineProblemReason[]): LineProblem[] =>
    reasons.map((reason) => ({ variantId, reason }));
  const RED = [{ variantId: '31', quantity: 1 }];
  const aPack = () => abandonedCaptureOf({ ...aBody(), orderItems: [{ variantId: '90', quantity: 1, contents: RED }] });

  it('keeps what is in a pack, in the row and in the question to the store', () => {
    // Act
    const kept = withSellableItems(aPack(), []);

    // Assert
    expect(kept?.items).toEqual([{ variantId: '90', quantity: 1, contents: RED }]);
    expect(abandonedQuoteRequestOf(aPack()).lines).toEqual(kept?.items);
  });

  it('keeps a pack the store refuses without its contents, which may name anything', () => {
    // Act
    const kept = withSellableItems(aPack(), refusing('90', 'pack-changed'));

    // Assert
    expect(kept?.items).toEqual([{ variantId: '90', quantity: 1 }]);
  });

  it('keeps a sold-out pack with what is in it: the store sells it', () => {
    expect(withSellableItems(aPack(), refusing('90', 'sold-out', 'too-few-left'))?.items).toEqual(aPack().items);
  });

  it.each(['too-many-units', 'too-many-products'] as const)(
    'keeps no contents at all once the cart is refused for %s, since no pack in it was checked',
    (reason) => {
      expect(withSellableItems(aPack(), refusing('12', reason))?.items).toEqual([{ variantId: '90', quantity: 1 }]);
    },
  );

  it('asks the store for its cart lines alone: no destination, phone, code or add-on', () => {
    // Arrange
    const capture = twoLines();

    // Act
    const request = abandonedQuoteRequestOf(capture);

    // Assert
    expect(request).toEqual({
      channel: 'storefront',
      lines: [
        { variantId: '12', quantity: 2 },
        { variantId: '99', quantity: 1 },
      ],
    });
  });

  it('drops a variant the store does not sell and keeps the rest', () => {
    // Arrange
    const capture = twoLines();

    // Act
    const kept = withSellableItems(capture, refusing('99', 'not-available'));

    // Assert
    expect(kept?.items).toEqual([{ variantId: '12', quantity: 2 }]);
    expect(kept?.phoneE164).toBe(capture.phoneE164);
  });

  it('keeps nothing when no variant of the cart is sold by the store', () => {
    // Arrange
    const capture = twoLines();

    // Act
    const kept = withSellableItems(capture, [...refusing('12', 'not-available'), ...refusing('99', 'not-available')]);

    // Assert
    expect(kept).toBeNull();
  });
});
