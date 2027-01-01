import { describe, expect, it } from 'vitest';
import {
  bulkProcessBodySchema,
  DOMAIN_EVENT_NAMES,
  isOutboxTopic,
  MAX_LINE_OFFERS_APPLIED,
  MAX_ORDER_PACKED_PRODUCTS,
  MAX_QUOTE_ADDONS,
  MAX_QUOTE_LINES,
  openReturnBodySchema,
  orderActivityDiffSchema,
  processReturnBodySchema,
  RETURN_ITEMS_MAX,
  RETURN_PRODUCTS_MAX,
  type ReturnLine,
  type ReturnProcessedPayload,
  returnProcessedPayloadOf,
  returnProcessedPayloadSchema,
  validateOutboxPayload,
} from '../src';

const FIRST_LATE_ID = 9_000_000;

const line = (change: Partial<ReturnLine> = {}): ReturnLine => ({
  productId: '3',
  variantId: '7',
  restockQty: 2,
  damagedQty: 1,
  missingQty: 0,
  ...change,
});

const event = (lines: readonly ReturnLine[]): ReturnProcessedPayload =>
  ({
    returnId: '7600000000000000001',
    codOrderId: '7600000000000000002',
    orderId: '9000001',
    storeId: '7600000000000000003',
    parcelId: '7600000000000000004',
    exchangeOrderId: '7600000000000000005',
    kind: 'exchange',
    processedAt: '2026-12-23T10:00:00.000Z',
    lines,
  }) as ReturnProcessedPayload;

describe('return.processed (D5303)', () => {
  it('is the outbox topic of the domain event', () => {
    expect(isOutboxTopic(DOMAIN_EVENT_NAMES.ReturnProcessed)).toBe(true);
  });

  it('carries the largest return inside the outbox limit and reads it back whole', () => {
    // Arrange
    const lines = Array.from({ length: RETURN_PRODUCTS_MAX }, (_, index) =>
      line({
        productId: String(FIRST_LATE_ID + index),
        variantId: String(FIRST_LATE_ID + 500 + index),
        restockQty: 999,
        damagedQty: 999,
        missingQty: 999,
      }),
    );

    // Act
    const payload = validateOutboxPayload(returnProcessedPayloadOf(event(lines)));

    // Assert
    expect(returnProcessedPayloadSchema.parse(payload)).toEqual(event(lines));
  });

  it('carries goods brought back without a parcel', () => {
    const none = { parcelId: null, exchangeOrderId: null };
    const byHand: ReturnProcessedPayload = { ...event([line()]), kind: 'after-delivery', ...none };

    const payload = validateOutboxPayload(returnProcessedPayloadOf(byHand));

    expect(returnProcessedPayloadSchema.parse(payload)).toEqual(byHand);
  });

  it('keeps a line whose product is not known', () => {
    const payload = returnProcessedPayloadOf(event([line({ productId: null })]));

    expect(returnProcessedPayloadSchema.parse(payload).lines).toEqual([line({ productId: null })]);
  });

  it.each([
    '',
    '3:7:2:1',
    '3:7:2:1:0:9',
    '3:7:2:1:',
    '3::2:1:0',
    '03:7:2:1:0',
    '3:7:-2:1:0',
    '3:7:2:1:0,',
    'a:7:2:1:0',
  ])('refuses the malformed lines "%s"', (lines) => {
    const payload = { ...returnProcessedPayloadOf(event([line()])), lines };

    expect(returnProcessedPayloadSchema.safeParse(payload).success).toBe(false);
  });

  it.each([-1, 1.5, Number.NaN])('never publishes the quantity %s', (missingQty) => {
    expect(() => returnProcessedPayloadOf(event([line({ missingQty })]))).toThrow();
  });
});

describe('the return bodies', () => {
  const product = { productId: '3', variantId: '7', totalQuantity: 3, damageQuantity: 1 };

  it('accepts the counted products, with or without a product id and notes', () => {
    const body = { products: [product, { ...product, productId: null, variantId: '8' }], notes: 'Box open' };

    expect(processReturnBodySchema.parse(body)).toEqual(body);
    expect(processReturnBodySchema.safeParse({ products: [{ ...product, productId: undefined }] }).success).toBe(true);
  });

  it.each([
    ['a repeated variant', { products: [product, { ...product, productId: null }] }],
    ['no product', { products: [] }],
    ['a negative quantity', { products: [{ ...product, damageQuantity: -1 }] }],
    ['half a unit', { products: [{ ...product, totalQuantity: 1.5 }] }],
    ['empty notes', { products: [product], notes: ' ' }],
    ['an unknown field', { products: [product], restock: true }],
  ])('refuses %s', (_label, body) => {
    expect(processReturnBodySchema.safeParse(body).success).toBe(false);
  });

  it('opens a return of whole units of distinct order lines', () => {
    const accepts = (items: unknown): boolean => openReturnBodySchema.safeParse({ items }).success;

    expect(
      accepts([
        { itemId: '1', quantity: 1 },
        { itemId: '2', quantity: 3 },
      ]),
    ).toBe(true);
    expect(
      accepts([
        { itemId: '1', quantity: 1 },
        { itemId: '1', quantity: 2 },
      ]),
    ).toBe(false);
    expect(accepts([{ itemId: '1', quantity: 0 }])).toBe(false);
    expect(accepts([])).toBe(false);
  });

  it('names a product of a pack beside its line, each product once', () => {
    const accepts = (items: unknown): boolean => openReturnBodySchema.safeParse({ items }).success;
    const shirt = { itemId: '1', componentId: '11', quantity: 1 };

    expect(accepts([shirt, { ...shirt, componentId: '12' }, { itemId: '2', componentId: null, quantity: 1 }])).toBe(
      true,
    );
    expect(accepts([shirt, shirt])).toBe(false);
    expect(accepts([shirt, { ...shirt, itemId: '2' }])).toBe(false);
    expect(accepts([{ ...shirt, componentId: 'x' }])).toBe(false);
  });

  it('has room for fifty packs of ten products, and for every product an order can hold', () => {
    const packs = Array.from({ length: 50 * 10 }, (_, index) => ({
      ...{ itemId: String(1 + Math.floor(index / 10)), componentId: String(1_000 + index), quantity: 1 },
    }));

    expect(openReturnBodySchema.safeParse({ items: packs }).success).toBe(true);
    expect(RETURN_PRODUCTS_MAX).toBe(MAX_QUOTE_LINES + MAX_ORDER_PACKED_PRODUCTS + MAX_QUOTE_ADDONS);
  });

  it('opens a return of the longest order: every line and packed product split by its offers, and every add-on', () => {
    const longest = Array.from({ length: MAX_QUOTE_LINES + MAX_ORDER_PACKED_PRODUCTS }).flatMap(() =>
      Array.from({ length: 1 + MAX_LINE_OFFERS_APPLIED }),
    );
    const items = Array.from({ length: longest.length + MAX_QUOTE_ADDONS }, (_, index) => ({
      itemId: String(index + 1),
      quantity: 1,
    }));

    // Assert
    expect(RETURN_ITEMS_MAX).toBe(items.length);
    expect(openReturnBodySchema.safeParse({ items }).success).toBe(true);
    expect(openReturnBodySchema.safeParse({ items: [...items, { itemId: '999999', quantity: 1 }] }).success).toBe(
      false,
    );
  });

  it('takes 1 to 100 distinct returns with one outcome in bulk', () => {
    const ids = Array.from({ length: 101 }, (_, index) => String(index + 1));
    const accepts = (body: unknown): boolean => bulkProcessBodySchema.safeParse(body).success;

    expect(accepts({ ids: ids.slice(1), outcome: 'restock' })).toBe(true);
    expect(accepts({ ids, outcome: 'restock' })).toBe(false);
    expect(accepts({ ids: [], outcome: 'damaged' })).toBe(false);
    expect(accepts({ ids: ['1', '1'], outcome: 'damaged' })).toBe(false);
    expect(accepts({ ids: ['1'], outcome: 'missing' })).toBe(false);
  });
});

describe('the activity of a return', () => {
  it.each(['return', 'exchange'])('names "%s" as the changed part of an order', (field) => {
    const diff = { codOrderId: '11', from: null, to: null, changedFields: [field] };

    expect(orderActivityDiffSchema.parse(diff)).toEqual(diff);
  });
});
