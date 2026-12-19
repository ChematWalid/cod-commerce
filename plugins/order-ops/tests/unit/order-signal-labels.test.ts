import { SUGGESTED_CANCEL_REASONS } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { OrderTotalChangedError } from '../../domain/edit/errors';
import { OrderNotFoundError } from '../../domain/errors';
import { cancelReasonGroupOf, editKindsOf, isUpsellSwitch, outcomeOf } from '../../domain/signals/classify';
import { SEEDED_CANCEL_GROUPS } from '../../domain/signals/constants';

describe('order-ops signal labels', () => {
  it('keeps one reason group per suggested cancel reason, in order', () => {
    // Assert
    expect(SEEDED_CANCEL_GROUPS).toHaveLength(SUGGESTED_CANCEL_REASONS.length);
    expect(SUGGESTED_CANCEL_REASONS.map((reason) => cancelReasonGroupOf(reason.name))).toEqual([
      ...SEEDED_CANCEL_GROUPS,
    ]);
    expect(cancelReasonGroupOf('A name the merchant typed')).toBe('custom');
    expect(cancelReasonGroupOf(null)).toBe('none');
  });

  it('names the kinds of an edit once, whatever the number of fields', () => {
    // Act / Assert
    expect(
      editKindsOf(['items', 'phone', 'address', 'deliveryType', 'shippingPriceSource', 'shipping', 'total']),
    ).toEqual(['items', 'buyer', 'delivery', 'shipping_override']);
    expect(editKindsOf([])).toEqual([]);
  });

  it('takes a quantity-only edit of a one-variant order for the upsell switch', () => {
    // Act / Assert
    expect(isUpsellSwitch(['items'], new Map([['7', 1]]))).toBe(true);
    expect(
      isUpsellSwitch(
        ['items'],
        new Map([
          ['7', 1],
          ['8', 1],
        ]),
      ),
    ).toBe(false);
    expect(isUpsellSwitch(['items', 'buyer'], new Map([['7', 1]]))).toBe(false);
  });

  it('labels a failure by its refusal code, a moved total, or error', () => {
    // Act / Assert
    expect(outcomeOf(new OrderNotFoundError())).toBe('refused:order-ops.order-not-found');
    expect(outcomeOf(new OrderTotalChangedError({} as never))).toBe('stale_409');
    expect(outcomeOf(new TypeError('boom +213555123456'))).toBe('error');
  });
});
