import { describe, expect, it } from 'vitest';
import { createOrderRequestSchema, orderQuoteRequestSchema } from '../../src/index';

const order = {
  storeId: '7301',
  orderClient: {
    name: 'Amine Benali',
    phone: '0550123456',
    wilayaCode: '16',
    communeOns: '1601',
    deliveryType: 'stopdesk',
  },
  orderItems: [{ variantId: '12', quantity: 2 }],
};

describe('createOrderRequestSchema', () => {
  it('accepts a store, a buyer, the lines and the total the agent saw, with the phone in E.164', () => {
    // Act
    const parsed = createOrderRequestSchema.parse({ ...order, expectedTotal: 8820 });

    // Assert
    expect([parsed.storeId, parsed.orderClient.phone, parsed.expectedTotal]).toEqual(['7301', '+213550123456', 8820]);
  });

  it.each([
    ['no expected total', order],
    ['a line price', { ...order, expectedTotal: 1, orderItems: [{ variantId: '12', quantity: 1, unitPrice: 1 }] }],
    ['a shipping price', { ...order, expectedTotal: 1, shipping: 0 }],
    ['no line', { ...order, expectedTotal: 1, orderItems: [] }],
    ['a store id that is no id', { ...order, expectedTotal: 1, storeId: 'main' }],
    ['no phone', { ...order, expectedTotal: 1, orderClient: { ...order.orderClient, phone: undefined } }],
  ])('refuses %s', (_case, body) => {
    expect(createOrderRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe('orderQuoteRequestSchema', () => {
  it('takes the order without a total', () => {
    expect(orderQuoteRequestSchema.safeParse(order).success).toBe(true);
    expect(orderQuoteRequestSchema.safeParse({ ...order, expectedTotal: 1 }).success).toBe(false);
  });
});
