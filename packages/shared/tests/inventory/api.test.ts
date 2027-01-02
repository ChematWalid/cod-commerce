import { describe, expect, it } from 'vitest';
import {
  addStockBatchBodySchema,
  addStockBodySchema,
  adjustStockBodySchema,
  correctEntryBodySchema,
  editStockItemBodySchema,
  MANUAL_STOCK_REASONS,
  STOCK_BATCH_MAX,
  STOCK_COUNT_ANSWERS_MAX,
  STOCK_NOTE_MAX,
  STOCK_QUANTITY_MAX,
} from '../../src/index';

const takes = (schema: { safeParse: (body: unknown) => { success: boolean } }, body: unknown): boolean =>
  schema.safeParse(body).success;
const row = (variantId: string, more: object = {}) => ({ variantId, quantity: 1, ...more });

describe('the body that adds stock', () => {
  it.each([
    ['a count', row('7')],
    ['a count of 0', row('7', { quantity: 0 })],
    ['a price and a low level', row('7', { price: 900, lowQuantity: 0 })],
  ])('takes %s', (_case, inventory) => {
    expect(takes(addStockBatchBodySchema, { inventories: [inventory] })).toBe(true);
  });

  it.each([
    ['no quantity', [{ variantId: '7' }]],
    ['a negative quantity', [row('7', { quantity: -1 })]],
    ['part of a unit', [row('7', { quantity: 1.5 })]],
    ['more units than a stock row holds', [row('7', { quantity: STOCK_QUANTITY_MAX + 1 })]],
    ['a negative price', [row('7', { price: -1 })]],
    ['an unknown field', [row('7', { productId: '3' })]],
    ['no row', []],
    ['one variant twice', [row('7'), row('7')]],
    ['too many rows', Array.from({ length: STOCK_BATCH_MAX + 1 }, (_, index) => row(String(index + 1)))],
  ])('refuses %s', (_case, inventories) => {
    expect(takes(addStockBatchBodySchema, { inventories })).toBe(false);
  });

  it('takes goods as unpaid unless the request says otherwise, once for all its variants', () => {
    const body = { inventories: [row('7'), row('8')] };

    expect(addStockBatchBodySchema.parse(body).isAlreadyPaid).toBe(false);
    expect(addStockBatchBodySchema.parse({ ...body, isAlreadyPaid: true }).isAlreadyPaid).toBe(true);
    expect(takes(addStockBatchBodySchema, { inventories: [row('7', { isAlreadyPaid: true })] })).toBe(false);
    expect(takes(addStockBodySchema, { quantity: 1, isAlreadyPaid: null })).toBe(false);
  });

  it('takes at least one unit for an item that is counted already', () => {
    expect([1, 0].map((quantity) => takes(addStockBodySchema, { quantity }))).toEqual([true, false]);
  });
});

describe('the body that corrects a stock entry', () => {
  const recordedAt = '2027-01-01T09:00:00.000Z';

  it.each([0, 10, STOCK_QUANTITY_MAX])('takes the %d units that really came', (units) => {
    expect(takes(correctEntryBodySchema, { recordedAt, units })).toBe(true);
  });

  it.each([
    ['fewer units than none', { recordedAt, units: -1 }],
    ['part of a unit', { recordedAt, units: 1.5 }],
    ['more units than a stock row holds', { recordedAt, units: STOCK_QUANTITY_MAX + 1 }],
    ['no time of the entry', { units: 10 }],
    ['a day for a time', { recordedAt: '2027-01-01', units: 10 }],
    ['a price', { recordedAt, units: 10, price: 400 }],
  ])('refuses %s', (_case, body) => {
    expect(takes(correctEntryBodySchema, body)).toBe(false);
  });
});

describe('the body that adjusts stock', () => {
  it.each(MANUAL_STOCK_REASONS)('takes "%s"', (reason) => {
    expect(takes(adjustStockBodySchema, { delta: 2, reason })).toBe(true);
  });

  it.each(['correction', 'stock_count'])('takes a "%s" that agrees with the figure', (reason) => {
    expect(takes(adjustStockBodySchema, { delta: 0, reason })).toBe(true);
  });

  const box = (shipmentId: string, isCounted: unknown = true) => ({ shipmentId, isCounted });
  const answering = (shipments: unknown, reason = 'stock_count') =>
    takes(adjustStockBodySchema, { delta: 1, reason, shipments });

  it.each(['correction', 'stock_count'])('takes what a "%s" says of boxes that are packed', (reason) => {
    expect(answering([box('7'), box('8', false)], reason)).toBe(true);
  });

  it.each([
    ['for a reason that is no count', [box('7')], 'theft_or_loss'],
    ['without a yes or no', [box('7', null)], 'stock_count'],
    ['twice for one box', [box('7'), box('7', false)], 'stock_count'],
    [
      'for more boxes than one count takes',
      Array.from({ length: STOCK_COUNT_ANSWERS_MAX + 1 }, (_, at) => box(String(at + 1))),
      'stock_count',
    ],
  ])('refuses answers %s', (_case, shipments, reason) => {
    expect(answering(shipments, reason)).toBe(false);
  });

  it.each([
    ['nothing to change', { delta: 0, reason: 'damaged' }],
    ['the reason of an event', { delta: -1, reason: 'order_dispatched' }],
    ['receiving less than nothing', { delta: -1, reason: 'received' }],
    ['a note too long', { delta: 1, reason: 'correction', note: 'x'.repeat(STOCK_NOTE_MAX + 1) }],
  ])('refuses %s', (_case, body) => {
    expect(takes(adjustStockBodySchema, body)).toBe(false);
  });
});

describe('the location of a stock act', () => {
  const acts = [
    ['a batch', addStockBatchBodySchema, { inventories: [row('7')] }],
    ['Add stock', addStockBodySchema, { quantity: 1 }],
    ['an adjustment', adjustStockBodySchema, { delta: 1, reason: 'correction' }],
  ] as const;

  it.each(acts)('may be named for %s, by its id only', (_act, schema, body) => {
    expect(takes(schema, { ...body, locationId: '9007199254740905' })).toBe(true);
    for (const locationId of ['Depot', '', null, 5]) expect(takes(schema, { ...body, locationId })).toBe(false);
  });

  it('is one for a whole batch, not one per row', () => {
    const inventories = [row('7', { locationId: '9007199254740905' })];

    expect(takes(addStockBatchBodySchema, { inventories })).toBe(false);
  });
});

describe('the body that edits a counted item', () => {
  it('takes a price, a low level, and no low level any more, but not an empty change', () => {
    const bodies = [{ price: 0 }, { lowQuantity: 3 }, { lowQuantity: null }, {}, { price: null }];

    expect(bodies.map((body) => takes(editStockItemBodySchema, body))).toEqual([true, true, true, false, false]);
  });
});
