import { describe, expect, it } from 'vitest';
import { collectedLineOf } from '../../dashboard/order-detail/model/collected-cash';
import { dialogOfAction, menuItemsOf } from '../../dashboard/order-detail/model/menu';

const TOTALS = {
  ...{ subtotal: 3_000, shipping: 500, shippingPriceSource: 'quote', discountTotal: 0 },
  ...{ total: 3_500, itemCount: 2, collected: null },
};

describe('the cash line of the order page (issue 811)', () => {
  it('says what was collected of a partly accepted order, also when it is the whole total', () => {
    const acceptance = { acceptanceId: '77', kind: 'partly-accepted', cash: 3_500 } as const;

    expect(collectedLineOf({ acceptance, totals: TOTALS })).toEqual({
      ...{ labelId: 'order-ops.exchange-collected', amount: 3_500 },
    });
  });

  it('says what the buyer of a returned order paid', () => {
    const acceptance = { acceptanceId: '78', kind: 'paid-on-return', cash: 500 } as const;

    expect(collectedLineOf({ acceptance, totals: { ...TOTALS, collected: 500 } })).toEqual({
      ...{ labelId: 'order-ops.paid-on-return', amount: 500 },
    });
  });

  it('says 0 of a parcel that brought in nothing, and nothing of an order that collects its total', () => {
    expect(collectedLineOf({ totals: { ...TOTALS, collected: 0 } })?.amount).toBe(0);
    expect(collectedLineOf({ acceptance: null, totals: TOTALS })).toBeNull();
    const whole = { acceptanceId: '79', kind: 'kept-everything', cash: 3_500 } as const;
    expect(collectedLineOf({ acceptance: whole, totals: TOTALS })).toBeNull();
  });

  it("leaves an exchange's cash to the lines of its own money", () => {
    const money = { credit: 3_000, state: 'due', collect: 500, owed: 0 } as const;
    const exchange = { ofOrderId: '1', siblingOrderId: null, conflictWith: null, money };

    expect(collectedLineOf({ exchange, totals: { ...TOTALS, collected: 500 } })).toBeNull();
  });
});

describe('the menu of the order page', () => {
  it.each(['record_acceptance', 'correct_acceptance'])('opens the same dialog for %s', (action) => {
    expect(menuItemsOf([action]).map((item) => item.action)).toEqual([action]);
    expect(dialogOfAction(action)).toBe('acceptance');
  });
});
