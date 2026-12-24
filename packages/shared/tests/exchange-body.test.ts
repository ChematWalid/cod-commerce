import { describe, expect, it } from 'vitest';
import { exchangeOrderBodySchema, exchangeQuoteBodySchema } from '../src/returns/api';

const quote = {
  orderClient: { name: 'Buyer', phone: '0555123456', wilayaCode: '16', communeOns: '1601', deliveryType: 'home' },
  orderItems: [{ variantId: '7', quantity: 1 }],
  returned: [{ itemId: '900', quantity: 1 }],
};
const order = { ...quote, total: 2_500, credit: 3_000 };

describe('the bodies of an exchange', () => {
  it('names what comes back, what goes out and, to place it, the money that was quoted', () => {
    expect(exchangeQuoteBodySchema.safeParse(quote).success).toBe(true);
    expect(exchangeOrderBodySchema.safeParse(order).success).toBe(true);
  });

  it.each<[string, object]>([
    ['nothing coming back', { returned: [] }],
    ['no unit of a line', { returned: [{ itemId: '900', quantity: 0 }] }],
    ['one line twice', { returned: [...quote.returned, ...quote.returned] }],
    ['no quoted total', { total: undefined }],
    ['no quoted credit', { credit: undefined }],
    ['half a dinar', { credit: 0.5 }],
    ['a price', { orderItems: [{ variantId: '7', quantity: 1, unitPrice: 1 }] }],
    ['an unknown field', { collect: 0 }],
  ])('refuses %s', (_case, change) => {
    expect(exchangeOrderBodySchema.safeParse({ ...order, ...change }).success).toBe(false);
  });
});
