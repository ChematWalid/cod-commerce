import { describe, expect, it } from 'vitest';
import {
  BUYER_NOTE_MAX,
  COD_ORDER_ROUTES,
  CUSTOM_FIELD_KINDS,
  IDEMPOTENCY_KEY_HEADER,
  INT_COLUMN_MAX,
  MAX_QUOTE_LINES,
  OUTBOX_TOPICS,
  SHIPPING_PRICE_SOURCES,
  clientHistoryQuerySchema,
  customFieldDefinitionSchema,
  idempotencyKeySchema,
  manualDiscountInputSchema,
  manualDiscountRemoveInputSchema,
  orderContactEditedPayloadSchema,
  orderContactInputSchema,
  orderEditInputSchema,
  orderEditedPayloadSchema,
  validateOutboxPayload,
} from '../../src/index';

const client = {
  name: 'Amine Benali',
  phone: '0550123456',
  wilayaCode: '16',
  communeOns: '1601',
  address: 'Rue 1',
  deliveryType: 'home',
};
const edit = { lines: [{ variantId: '12', quantity: 2 }], client, expectedTotal: 8820 };

describe('orderEditInputSchema', () => {
  it('accepts a cart, a buyer and the total the agent saw, with the phone in E.164', () => {
    const parsed = orderEditInputSchema.parse(edit);

    expect(parsed.client?.phone).toBe('+213550123456');
    expect(parsed.expectedTotal).toBe(8820);
  });

  it('accepts a cart without a buyer, which keeps the stored one', () => {
    const cartOnly = { lines: edit.lines, expectedTotal: edit.expectedTotal };

    expect(orderEditInputSchema.parse(cartOnly).client).toBeUndefined();
  });

  it('accepts a buyer without a cart, which keeps the stored goods', () => {
    expect(orderEditInputSchema.parse({ client, expectedTotal: edit.expectedTotal }).lines).toBeUndefined();
  });

  it('accepts a manual shipping price only with its source', () => {
    expect(orderEditInputSchema.safeParse({ ...edit, shippingPrice: 400, shippingPriceSource: 'manual' }).success).toBe(
      true,
    );
    expect(orderEditInputSchema.safeParse({ ...edit, shippingPrice: 400 }).success).toBe(false);
    expect(orderEditInputSchema.safeParse({ ...edit, shippingPrice: -1, shippingPriceSource: 'manual' }).success).toBe(
      false,
    );
    expect(SHIPPING_PRICE_SOURCES).toEqual(['quote', 'manual']);
  });

  it.each([
    ['no line', { ...edit, lines: [] }],
    ['a zero quantity', { ...edit, lines: [{ variantId: '12', quantity: 0 }] }],
    ['too many lines', { ...edit, lines: Array.from({ length: MAX_QUOTE_LINES + 1 }, () => edit.lines[0]) }],
    ['a note past the bound', { ...edit, client: { ...client, note: 'x'.repeat(BUYER_NOTE_MAX + 1) } }],
    ['a bad phone', { ...edit, client: { ...client, phone: 'abc' } }],
    ['a fractional total', { ...edit, expectedTotal: 10.5 }],
  ])('refuses %s', (_name, body) => {
    expect(orderEditInputSchema.safeParse(body).success).toBe(false);
  });

  it.each(['businessId', 'storeId', 'channel', 'total'])('never accepts %s from the body', (key) => {
    expect(orderEditInputSchema.safeParse({ ...edit, [key]: '1' }).success).toBe(false);
  });
});

describe('manualDiscountInputSchema', () => {
  it('needs a positive whole amount, a note and the total the agent saw', () => {
    expect(manualDiscountInputSchema.safeParse({ amount: 500, note: 'goodwill', expectedTotal: 3100 }).success).toBe(
      true,
    );
    expect(manualDiscountInputSchema.safeParse({ amount: 500, note: 'goodwill' }).success).toBe(false);
    expect(manualDiscountInputSchema.safeParse({ amount: 0, note: 'x', expectedTotal: 3100 }).success).toBe(false);
    expect(manualDiscountInputSchema.safeParse({ amount: 5, note: ' ', expectedTotal: 3100 }).success).toBe(false);
  });
});

describe('manualDiscountRemoveInputSchema', () => {
  it('reads the total the agent saw from a query string, and needs it', () => {
    expect(manualDiscountRemoveInputSchema.parse({ expectedTotal: '3100' })).toEqual({ expectedTotal: 3100 });
    expect(manualDiscountRemoveInputSchema.safeParse({}).success).toBe(false);
    expect(manualDiscountRemoveInputSchema.safeParse({ expectedTotal: '10.5' }).success).toBe(false);
  });
});

describe('customFieldDefinitionSchema', () => {
  const base = {
    key: 'gift_wrap',
    label: { ar: 'تغليف', en: 'Gift wrap' },
    kind: 'text',
    required: false,
    active: true,
  };

  it('accepts each kind, and a choice only with options', () => {
    expect(CUSTOM_FIELD_KINDS).toEqual(['text', 'number', 'choice']);
    expect(customFieldDefinitionSchema.safeParse(base).success).toBe(true);
    expect(customFieldDefinitionSchema.safeParse({ ...base, kind: 'choice' }).success).toBe(false);
    expect(customFieldDefinitionSchema.safeParse({ ...base, kind: 'choice', options: ['a', 'b'] }).success).toBe(true);
  });

  it('reads a null options or sort order, as GraphQL sends an unset field, as not given', () => {
    const parsed = customFieldDefinitionSchema.safeParse({ ...base, options: null, sortOrder: null });
    expect(parsed.success && [parsed.data.options, parsed.data.sortOrder]).toEqual([undefined, undefined]);
    expect(customFieldDefinitionSchema.safeParse({ ...base, kind: 'choice', options: null }).success).toBe(false);
  });

  it('takes a sort order up to what its column holds', () => {
    expect(customFieldDefinitionSchema.safeParse({ ...base, sortOrder: INT_COLUMN_MAX }).success).toBe(true);
    expect(customFieldDefinitionSchema.safeParse({ ...base, sortOrder: INT_COLUMN_MAX + 1 }).success).toBe(false);
  });

  it('refuses a key that is not a lowercase slug', () => {
    expect(customFieldDefinitionSchema.safeParse({ ...base, key: 'Gift Wrap' }).success).toBe(false);
  });
});

describe('clientHistoryQuerySchema', () => {
  it('is keyed by order id and refuses a phone, which would land in access logs (issue 592)', () => {
    expect(clientHistoryQuerySchema.safeParse({ orderId: '1234567890123' }).success).toBe(true);
    expect(clientHistoryQuerySchema.safeParse({ orderId: '1234567890123', phone: '0550123456' }).success).toBe(false);
    expect(clientHistoryQuerySchema.safeParse({}).success).toBe(false);
  });
});

describe('orderContactInputSchema', () => {
  it('takes the name, phone and address only: no cart, delivery or price', () => {
    const contact = { name: 'Amina B.', phone: '0550123456', address: 'Rue 1' };
    expect(orderContactInputSchema.parse(contact).phone).toBe('+213550123456');
    expect(orderContactInputSchema.safeParse({ ...contact, wilayaCode: '16' }).success).toBe(false);
    expect(orderContactInputSchema.safeParse({ ...contact, storeId: '1' }).success).toBe(false);
  });
});

describe('idempotency and routes', () => {
  it('names the header and accepts only a uuid', () => {
    expect(IDEMPOTENCY_KEY_HEADER).toBe('idempotency-key');
    expect(idempotencyKeySchema.safeParse('c0a8012e-7d1f-4b6a-9f00-123456789abc').success).toBe(true);
    expect(idempotencyKeySchema.safeParse('not-a-uuid').success).toBe(false);
  });

  it('shares the dashboard paths', () => {
    expect(COD_ORDER_ROUTES).toEqual({
      detail: '/cod-orders/$orderId',
      create: '/cod-orders/create',
      edit: '/cod-orders/$orderId/edit',
    });
  });
});

describe('order edit outbox events', () => {
  const edited = {
    orderId: '17',
    codOrderId: '1234567890123',
    storeId: '9876543210',
    totalBefore: 5700,
    totalAfter: 8820,
    actorKind: 'staff',
  };
  const contact = { orderId: '17', codOrderId: '1234567890123', storeId: '9876543210' };

  it('registers both topics and passes the outbox check', () => {
    expect(OUTBOX_TOPICS).toContain('order.edited');
    expect(OUTBOX_TOPICS).toContain('order.contact_edited');
    expect(validateOutboxPayload(orderEditedPayloadSchema.parse(edited))).toEqual(edited);
    expect(validateOutboxPayload(orderContactEditedPayloadSchema.parse(contact))).toEqual(contact);
  });

  it('leaves out a phone or an extra key', () => {
    expect(orderContactEditedPayloadSchema.parse({ ...contact, phone: '+213550123456' })).toEqual(contact);
    expect(orderEditedPayloadSchema.parse({ ...edited, note: 'x' })).toEqual(edited);
  });
});
