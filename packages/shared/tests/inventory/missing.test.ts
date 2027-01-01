import { describe, expect, it } from 'vitest';
import {
  missingUnitsQuerySchema,
  settleMissingBodySchema,
  STOCK_NOTE_MAX,
  stockHistoryCursorOf,
} from '../../src/index';

const takes = (schema: { safeParse: (input: unknown) => { success: boolean } }, input: unknown): boolean =>
  schema.safeParse(input).success;

describe('the query of the missing units', () => {
  it('asks for the missing ones, 50 a page, when nothing is said', () => {
    expect(missingUnitsQuerySchema.parse({})).toEqual({ kind: 'missing', limit: 50 });
  });

  it('reads stores, a carrier account or none, and the cursor it wrote', () => {
    const position = { recordedAt: new Date('2026-12-28T10:00:00.123Z'), id: '901' };
    const query = { kind: 'written-off', storeIds: '11,12', carrierAccountId: 'none' };

    expect(missingUnitsQuerySchema.parse({ ...query, after: stockHistoryCursorOf(position) })).toEqual({
      ...{ kind: 'written-off', storeIds: ['11', '12'], carrierAccountId: 'none' },
      ...{ after: position, limit: 50 },
    });
    expect(takes(missingUnitsQuerySchema, { carrierAccountId: '77' })).toBe(true);
  });

  it.each([
    ['a kind it does not know', { kind: 'found' }],
    ['no store at all', { storeIds: '' }],
    ['a carrier account that is no id', { carrierAccountId: 'yalidine' }],
    ['both ways at once', { after: '2026-12-28T10:00:00.123Z_1', before: '2026-12-28T10:00:00.123Z_2' }],
    ['a filter nobody offers', { variantId: '7' }],
  ])('refuses %s', (_case, query) => {
    expect(takes(missingUnitsQuerySchema, query)).toBe(false);
  });
});

describe('the body that settles missing units', () => {
  const body = { from: 'missing', outcome: 'restock', quantity: 1, seen: 2 };

  it.each([
    ['found units, at a location, with a note', { ...body, locationId: '88', note: 'In the van' }],
    ['all that are open', { ...body, quantity: 2 }],
    ['units that came back damaged', { ...body, outcome: 'damaged' }],
    ['units given up', { ...body, outcome: 'written-off' }],
    ['units given up and found later', { ...body, from: 'written-off' }],
  ])('takes %s', (_case, settled) => {
    expect(takes(settleMissingBodySchema, settled)).toBe(true);
  });

  it.each([
    ['giving up what is given up', { ...body, from: 'written-off', outcome: 'written-off' }],
    ['making units missing again', { ...body, from: 'written-off', outcome: 'missing' }],
    ['more than is open', { ...body, quantity: 3 }],
    ['no unit', { ...body, quantity: 0 }],
    ['part of a unit', { ...body, quantity: 1.5 }],
    ['no count the member saw', { ...body, seen: undefined }],
    ['a location for units that are not put anywhere', { ...body, outcome: 'damaged', locationId: '88' }],
    ['a note that is too long', { ...body, note: 'x'.repeat(STOCK_NOTE_MAX + 1) }],
    ['a price', { ...body, price: 900 }],
  ])('refuses %s', (_case, settled) => {
    expect(takes(settleMissingBodySchema, settled)).toBe(false);
  });
});
