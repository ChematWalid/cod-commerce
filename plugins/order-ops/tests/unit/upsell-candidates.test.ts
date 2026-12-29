import { OFFER_OPTIONS_MAX } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { candidatesOf, NO_BREAKS, upsellLineOf } from '../../domain/upsell/candidates';
import { offerOptionsOf, unavailableOptionsOf } from '../../domain/upsell/option-shape';
import { anItem } from '../fakes/edit-fakes';

const STORED = { quantity: 1, total: 5_700, shipping: 600 };

describe('upsell candidates (D4304)', () => {
  it('prices the tiers above one piece and a free-delivery threshold that is also a tier once, as a tier', () => {
    // Act
    const candidates = candidatesOf(1, { tiers: [2, 3], freeDeliveryAt: [3] });

    // Assert
    expect(candidates).toEqual([
      { kind: 'tier', quantity: 2 },
      { kind: 'tier', quantity: 3 },
    ]);
  });

  it('adds a free-delivery threshold above the tiers, smallest first', () => {
    // Act
    const candidates = candidatesOf(1, { tiers: [3, 2], freeDeliveryAt: [5] });

    // Assert
    expect(candidates.map((candidate) => [candidate.kind, candidate.quantity])).toEqual([
      ['tier', 2],
      ['tier', 3],
      ['free_delivery', 5],
    ]);
  });

  it('skips the tier the order is at and those below it, and offers nothing above every tier', () => {
    // Act
    const atTier = candidatesOf(2, { tiers: [2, 3], freeDeliveryAt: [] });
    const above = candidatesOf(4, { tiers: [2, 3], freeDeliveryAt: [3] });

    // Assert
    expect(atTier).toEqual([{ kind: 'tier', quantity: 3 }]);
    expect([above, candidatesOf(1, NO_BREAKS)]).toEqual([[], []]);
  });

  it(`caps the candidates at ${String(OFFER_OPTIONS_MAX)}, keeping the smallest`, () => {
    // Act
    const candidates = candidatesOf(1, { tiers: [9, 8, 7, 6, 5, 4, 3, 2], freeDeliveryAt: [10] });

    // Assert
    expect(candidates.map((candidate) => candidate.quantity)).toEqual([2, 3, 4, 5, 6, 7]);
  });

  it('raises a pack with what is in it', () => {
    // Arrange
    const contents = [{ variantId: '31', quantity: 1 }];

    // Act
    const line = upsellLineOf([anItem('90', 1, 2_400, { contents })]);

    // Assert
    expect(line).toEqual({ variantId: '90', productId: '790', quantity: 1, contents });
  });

  it('raises a single cart line only: two products, a gift or an add-on make the order multi-line', () => {
    // Arrange
    const single = [anItem('7', 1, 2_500)];
    const twoProducts = [anItem('7', 1, 2_500), anItem('8', 1, 1_000)];
    const gift = [anItem('7', 1, 2_500, { giftOfferId: '5', kind: 'gift' })];
    const addon = [anItem('7', 1, 0, { addonOfferId: '6', kind: 'addon' })];

    // Act
    const lines = [single, twoProducts, gift, addon, []].map(upsellLineOf);

    // Assert
    expect(lines).toEqual([{ variantId: '7', productId: '77', quantity: 1, contents: null }, null, null, null, null]);
  });
});

describe('upsell option shape (D4304)', () => {
  it('measures each delta from the stored total and marks the smallest quantity closest', () => {
    // Act
    const options = offerOptionsOf(STORED, [
      { kind: 'tier', quantity: 2, total: 8_820, shipping: 600 },
      { kind: 'tier', quantity: 3, total: 11_100, shipping: 600 },
    ]);

    // Assert
    expect(options).toEqual({
      now: { kind: 'now', quantity: 1, total: 5_700, delta: 0, closest: false, freeDelivery: false },
      options: [
        { kind: 'tier', quantity: 2, total: 8_820, delta: 3_120, closest: true, freeDelivery: false },
        { kind: 'tier', quantity: 3, total: 11_100, delta: 5_400, closest: false, freeDelivery: false },
      ],
    });
  });

  it('keeps a free-delivery threshold only when it frees a delivery the order still pays', () => {
    // Arrange
    const threshold = { kind: 'free_delivery', quantity: 4, total: 9_000, shipping: 0 } as const;
    const notFreed = { ...threshold, shipping: 600 };

    // Act
    const freed = offerOptionsOf(STORED, [threshold]);
    const unchanged = offerOptionsOf(STORED, [notFreed]);
    const alreadyFree = offerOptionsOf({ ...STORED, shipping: 0 }, [threshold]);

    // Assert
    expect(freed.options).toEqual([
      { kind: 'free_delivery', quantity: 4, total: 9_000, delta: 3_300, closest: true, freeDelivery: true },
    ]);
    expect([unchanged.options, alreadyFree.options]).toEqual([[], []]);
    expect(alreadyFree.now.freeDelivery).toBe(true);
  });

  it('answers a multi-line order with the order now and no option', () => {
    // Act
    const options = unavailableOptionsOf({ ...STORED, quantity: 3 }, 'multi-line');

    // Assert
    expect(options).toEqual({
      now: { kind: 'now', quantity: 3, total: 5_700, delta: 0, closest: false, freeDelivery: false },
      options: [],
      unavailable: 'multi-line',
    });
  });
});
