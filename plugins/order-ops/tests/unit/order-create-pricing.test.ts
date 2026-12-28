import { lineKeyOf } from '../../dashboard/order-create/model/form';
import { describe, expect, it } from 'vitest';
import { GENERIC_ERROR_MESSAGE_ID } from '../../dashboard/model/api-error';
import {
  IDLE_PRICING,
  pricingOfError,
  pricingOfPreview,
  pricingOfQuote,
  pricingOfStored,
  submitBlockOf,
  unavailableIdsOf,
  withPrefillFlags,
} from '../../dashboard/order-create/model/pricing';
import { refusalOutcomeOf, TOTAL_CHANGED_MESSAGE_ID } from '../../dashboard/order-create/model/refusal';

describe('submit block', () => {
  const ready = pricingOfQuote({
    total: 8100,
    shipping: 400,
    discounts: 0,
    unavailableVariantIds: [],
    deliveryPriced: true,
  });
  const input = { hasStore: true, errors: new Set<never>(), pricing: ready, changed: true };

  it('is open when the form is complete and priced', () => {
    expect(submitBlockOf(input)).toBeNull();
  });

  it('names what to add first, then what to fill in', () => {
    expect(submitBlockOf({ ...input, errors: new Set(['lines', 'name'] as const) })).toBe('order-ops.form-block-lines');
    expect(submitBlockOf({ ...input, errors: new Set(['name'] as const) })).toBe('order-ops.form-block-fields');
  });

  it('waits for the total while the server has not answered', () => {
    expect(submitBlockOf({ ...input, pricing: { ...IDLE_PRICING, status: 'pending' } })).toBe(
      'order-ops.form-block-pricing',
    );
  });

  it('stays closed until an unavailable product is removed (a duplicate)', () => {
    const pricing = pricingOfQuote({
      total: 8100,
      shipping: 400,
      discounts: 0,
      unavailableVariantIds: ['99'],
      deliveryPriced: true,
    });

    expect(submitBlockOf({ ...input, pricing })).toBe('order-ops.form-block-unavailable');
  });

  it('stays closed until delivery is priced', () => {
    const pricing = pricingOfQuote({
      total: 8100,
      shipping: 0,
      discounts: 0,
      unavailableVariantIds: [],
      deliveryPriced: false,
    });

    expect(submitBlockOf({ ...input, pricing })).toBe('order-ops.form-block-delivery');
  });

  it('has nothing to save for an edit that changed nothing', () => {
    expect(submitBlockOf({ ...input, changed: false })).toBe('order-ops.form-block-unchanged');
  });

  it('is closed for a server refusal of the cart, naming the products it listed', () => {
    const error = { extensions: { code: 'order-ops.edit-variant-unavailable', unavailableVariantIds: ['11'] } };
    const pricing = pricingOfError(error, 'order-ops.edit-variant-unavailable');

    expect(unavailableIdsOf(error)).toEqual(['11']);
    expect(submitBlockOf({ ...input, pricing })).toBe('order-ops.form-block-unavailable');
  });
});

describe('server pricing views', () => {
  it('reads an edit preview as the money after the edit, its change and its priced lines', () => {
    const totals = { goods: 7000, shipping: 400, discounts: 0, total: 7400 };

    const view = pricingOfPreview({
      before: { ...totals, total: 7900 },
      after: totals,
      delta: -500,
      drift: 0,
      lines: [{ variantId: '11', quantity: 2, unitPrice: 3500, lineTotal: 7000, contents: null }],
    });

    expect(view).toMatchObject({ status: 'ready', total: 7400, delta: -500 });
    expect(view.lineTotals.get(lineKeyOf({ variantId: '11', contents: null }))).toBe(7000);
  });

  it('reads a refusal that says delivery is unavailable as an unpriced delivery', () => {
    const view = pricingOfError(
      { extensions: { code: 'order-ops.delivery-unavailable' } },
      'order-ops.delivery-unavailable',
    );

    expect(view.deliveryPriced).toBe(false);
  });
});

describe('a refused submit', () => {
  it('asks again with a fresh key when the total changed', () => {
    expect(refusalOutcomeOf(TOTAL_CHANGED_MESSAGE_ID)).toEqual({ freshKey: true, asksAgain: true });
  });

  it('uses a fresh key after any server refusal, but keeps the key after a failure with no code', () => {
    expect(refusalOutcomeOf('order-ops.order-out-of-stock')).toEqual({ freshKey: true, asksAgain: false });
    expect(refusalOutcomeOf(GENERIC_ERROR_MESSAGE_ID)).toEqual({ freshKey: false, asksAgain: false });
  });
});

describe('duplicate prefill flags', () => {
  it("marks the prefill's unavailable products until the live quote answers, then trusts the quote", () => {
    const pending = { ...IDLE_PRICING, status: 'pending' as const };
    const ready = pricingOfQuote({
      total: 1,
      shipping: 0,
      discounts: 0,
      unavailableVariantIds: [],
      deliveryPriced: true,
    });

    expect(withPrefillFlags(pending, ['99']).unavailableVariantIds).toEqual(['99']);
    expect(withPrefillFlags(ready, ['99']).unavailableVariantIds).toEqual([]);
  });
});

describe('an edit form before any change', () => {
  it("shows the order's own stored money, with no change from it", () => {
    // Act
    const view = pricingOfStored({
      subtotal: 6400,
      shipping: 600,
      shippingPriceSource: 'quote',
      discountTotal: 640,
      total: 6360,
      itemCount: 2,
    });

    // Assert
    expect(view).toMatchObject({ status: 'ready', total: 6360, shipping: 600, discounts: 640, delta: null });
  });
});
