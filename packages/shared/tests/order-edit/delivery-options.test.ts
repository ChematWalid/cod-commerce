import { describe, expect, it } from 'vitest';
import { orderShippingQuoteQuerySchema, stopdeskOptionsQuerySchema } from '../../src/index';

describe('order delivery option queries', () => {
  it('reads a REST query string: the commune as a number and the stop-desk flag as a boolean', () => {
    const parsed = orderShippingQuoteQuerySchema.parse({ provinceCode: '16', townOns: '1601', stopdesk: 'true' });

    expect(parsed).toEqual({ provinceCode: '16', townOns: 1601, stopdesk: true });
  });

  it('reads GraphQL arguments and leaves an absent commune out', () => {
    const parsed = orderShippingQuoteQuerySchema.parse({ provinceCode: '09', stopdesk: false });

    expect(parsed).toEqual({ provinceCode: '09', stopdesk: false });
  });

  it.each([
    { provinceCode: '70', stopdesk: 'true' },
    { provinceCode: '16', stopdesk: 'yes' },
    { provinceCode: '16', townOns: 'abc', stopdesk: 'false' },
    { provinceCode: '16', stopdesk: 'false', waive: 'true' },
  ])('refuses %j', (query) => {
    expect(orderShippingQuoteQuerySchema.safeParse(query).success).toBe(false);
  });

  it('takes a wilaya and nothing else for the stop-desk communes', () => {
    expect(stopdeskOptionsQuerySchema.safeParse({ provinceCode: '16' }).success).toBe(true);
    expect(stopdeskOptionsQuerySchema.safeParse({ provinceCode: '16', storeId: '1' }).success).toBe(false);
  });
});
