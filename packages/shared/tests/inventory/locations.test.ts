import { describe, expect, it } from 'vitest';
import {
  consolidateStockBodySchema,
  createLocationBodySchema,
  LOCATION_ADDRESS_MAX,
  LOCATION_KINDS,
  LOCATION_NAME_MAX,
  STOCK_QUANTITY_MAX,
  transferStockBodySchema,
  updateLocationBodySchema,
} from '../../src/index';

const takes = (schema: { safeParse: (body: unknown) => { success: boolean } }, body: unknown): boolean =>
  schema.safeParse(body).success;

const LOCATION = { name: 'Depot', kind: 'warehouse', wilayaCode: '16', address: 'Rue 1', shipsFromHere: true };
const TRANSFER = { variantId: '7', fromLocationId: '11', toLocationId: '12', quantity: 3 };

const BAD_FIELDS: [string, object][] = [
  ['an unknown field', { isDefault: true }],
  ['an empty name', { name: '  ' }],
  ['a name too long', { name: 'x'.repeat(LOCATION_NAME_MAX + 1) }],
  ['a name of two lines', { name: 'a\nb' }],
  ['a kind nobody knows', { kind: 'van' }],
  ['a wilaya that does not exist', { wilayaCode: '70' }],
  ['a wilaya written as a number', { wilayaCode: 16 }],
  ['an empty address', { address: '' }],
  ['an address too long', { address: 'x'.repeat(LOCATION_ADDRESS_MAX + 1) }],
  ['shipping that is not yes or no', { shipsFromHere: 'yes' }],
];

describe('the body that creates a location', () => {
  it.each(LOCATION_KINDS)('takes a %s, with or without a wilaya and an address', (kind) => {
    expect(takes(createLocationBodySchema, { ...LOCATION, kind })).toBe(true);
    expect(takes(createLocationBodySchema, { ...LOCATION, kind, wilayaCode: null, address: null })).toBe(true);
  });

  it.each(BAD_FIELDS)('refuses %s', (_case, change) => {
    expect(takes(createLocationBodySchema, { ...LOCATION, ...change })).toBe(false);
  });

  it.each(Object.keys(LOCATION))('needs "%s"', (field) => {
    expect(takes(createLocationBodySchema, { ...LOCATION, [field]: undefined })).toBe(false);
  });
});

describe('the body that edits a location', () => {
  it('takes one field, but not an empty change', () => {
    expect([{ name: 'Shop' }, { wilayaCode: null }, {}].map((body) => takes(updateLocationBodySchema, body))).toEqual([
      true,
      true,
      false,
    ]);
  });

  it.each(BAD_FIELDS)('refuses %s', (_case, change) => {
    expect(takes(updateLocationBodySchema, change)).toBe(false);
  });
});

describe('the body that moves units between locations', () => {
  it('takes whole units from one location to another', () => {
    expect(takes(transferStockBodySchema, TRANSFER)).toBe(true);
  });

  it.each([
    ['an unknown field', { reason: 'transfer' }],
    ['no unit', { quantity: 0 }],
    ['a negative quantity', { quantity: -1 }],
    ['part of a unit', { quantity: 1.5 }],
    ['more units than a stock row holds', { quantity: STOCK_QUANTITY_MAX + 1 }],
    ['the same location twice', { toLocationId: TRANSFER.fromLocationId }],
    ['a location that is not an id', { toLocationId: 'Depot' }],
  ])('refuses %s', (_case, change) => {
    expect(takes(transferStockBodySchema, { ...TRANSFER, ...change })).toBe(false);
  });
});

describe('the body that brings all stock into one location', () => {
  it('names that location and nothing else', () => {
    const bodies = [{ toLocationId: '11' }, {}, { toLocationId: 'Depot' }, { toLocationId: '11', quantity: 1 }];

    expect(bodies.map((body) => takes(consolidateStockBodySchema, body))).toEqual([true, false, false, false]);
  });
});
