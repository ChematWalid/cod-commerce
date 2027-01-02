import { describe, expect, it } from 'vitest';
import {
  adjustPackagingBodySchema,
  createPackagingBodySchema,
  PACKAGING_NAME_MAX,
  PACKAGING_PRODUCTS_MAX,
  STOCK_QUANTITY_MAX,
  updatePackagingBodySchema,
} from '../../src/index';

const takes = (schema: { safeParse: (body: unknown) => { success: boolean } }, body: unknown): boolean =>
  schema.safeParse(body).success;

const BAD_FIELDS: [string, object][] = [
  ['an unknown field', { available: 3 }],
  ['an empty name', { name: '  ' }],
  ['a name of two lines', { name: 'a\nb' }],
  ['a name too long', { name: 'x'.repeat(PACKAGING_NAME_MAX + 1) }],
  ['a price with centimes', { price: 12.5 }],
  ['a price below 0', { price: -1 }],
  ['a low level below 0', { lowQuantity: -1 }],
  ['the same product twice', { productIds: ['7', '7'] }],
  ['a product id that is no id', { productIds: ['box'] }],
  ['too many products', { productIds: Array.from({ length: PACKAGING_PRODUCTS_MAX + 1 }, (_, i) => String(i + 1)) }],
];

describe('the body that creates a packaging', () => {
  it('needs a name only: no count, no low level and no product otherwise', () => {
    expect(createPackagingBodySchema.parse({ name: ' Small box ' })).toEqual({
      ...{ name: 'Small box', lowQuantity: null, productIds: [], quantity: 0, isAlreadyPaid: false },
    });
  });

  it.each([...BAD_FIELDS, ['half a unit', { quantity: 0.5 }]])('refuses %s', (_case, change) => {
    expect(takes(createPackagingBodySchema, { name: 'Small box', ...change })).toBe(false);
  });
});

describe('the body that edits a packaging', () => {
  it('takes one field, a price taken away too, but not an empty change', () => {
    const bodies = [{ name: 'Bag' }, { price: null }, { lowQuantity: null }, { isArchived: true }, {}];

    expect(bodies.map((body) => takes(updatePackagingBodySchema, body))).toEqual([true, true, true, true, false]);
  });

  it.each([...BAD_FIELDS, ['a count', { quantity: 3 }]])('refuses %s', (_case, change) => {
    expect(takes(updatePackagingBodySchema, change)).toBe(false);
  });
});

describe('the body that corrects a packaging count', () => {
  it.each([
    ['more that were received', { delta: 3, reason: 'received' }, true],
    ['a count that changes nothing', { delta: 0, reason: 'stock_count' }, true],
    ['a loss that changes nothing', { delta: 0, reason: 'theft_or_loss' }, false],
    ['fewer that were received', { delta: -3, reason: 'received' }, false],
    ['a reason only orders have', { delta: -1, reason: 'order_dispatched' }, false],
    ['a location', { delta: 1, reason: 'correction', locationId: '11' }, false],
    ['too many units', { delta: STOCK_QUANTITY_MAX + 1, reason: 'correction' }, false],
  ])('%s', (_case, body, isTaken) => {
    expect(takes(adjustPackagingBodySchema, body)).toBe(isTaken);
  });
});
