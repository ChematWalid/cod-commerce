import { describe, expect, it } from 'vitest';
import {
  DELIVERY_PRICING_ERROR_CODES,
  deliveryFeeCommuneRatesInputSchema,
  DELIVERY_SPEEDS,
  FEE_GROUP_NAME_MAX,
  MAX_DELIVERY_PRICE,
  MAX_OVERWEIGHT_ALLOWANCE_KG,
  MAX_OVERWEIGHT_RATE,
  WILAYA_CODES,
  WILAYA_COUNT,
  deliveryFeeGroupInputSchema,
  deliveryFeeGroupSchema,
  shippingQuoteSchema,
  QUOTE_PRICE_SOURCES,
} from '../src/index';

const rateOf = (provinceCode: string) => ({
  provinceCode,
  homePrice: 600,
  deskPrice: 400,
  deliveryEnabled: true,
  deskEnabled: true,
});

const allRates = () => WILAYA_CODES.map(rateOf);

const validInput = () => ({
  name: 'Standard',
  carrierId: null,
  chargeOverweight: true,
  overweightAllowanceKg: 5,
  overweightRate: 50,
  rates: allRates(),
});

const issuesOf = (input: unknown): string[] => {
  const result = deliveryFeeGroupInputSchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
};

describe('constants', () => {
  it('pins the bounds of a fee group', () => {
    expect(FEE_GROUP_NAME_MAX).toBe(80);
    expect(MAX_DELIVERY_PRICE).toBe(100_000);
    expect(MAX_OVERWEIGHT_ALLOWANCE_KG).toBe(100);
    expect(MAX_OVERWEIGHT_RATE).toBe(10_000);
    expect(DELIVERY_SPEEDS).toEqual(['standard']);
  });
});

describe('deliveryFeeGroupInputSchema', () => {
  it('accepts a group with one rate for each wilaya', () => {
    const parsed = deliveryFeeGroupInputSchema.parse(validInput());

    expect(parsed.rates).toHaveLength(WILAYA_COUNT);
    expect(parsed.carrierId).toBeNull();
  });

  it('trims the name and refuses a blank or too long one', () => {
    expect(deliveryFeeGroupInputSchema.parse({ ...validInput(), name: '  Express  ' }).name).toBe('Express');
    expect(issuesOf({ ...validInput(), name: '   ' })).toContain(DELIVERY_PRICING_ERROR_CODES.INVALID_INPUT);
    expect(issuesOf({ ...validInput(), name: 'x'.repeat(FEE_GROUP_NAME_MAX + 1) })).not.toEqual([]);
    expect(issuesOf({ ...validInput(), name: 'x'.repeat(FEE_GROUP_NAME_MAX) })).toEqual([]);
  });

  it('refuses a name with a control character', () => {
    expect(issuesOf({ ...validInput(), name: 'Std\u0000' })).not.toEqual([]);
  });

  it.each([-1, 1.5, MAX_DELIVERY_PRICE + 1])('refuses the price %d', (price) => {
    const rates = allRates().map((rate, index) => (index === 0 ? { ...rate, homePrice: price } : rate));

    expect(issuesOf({ ...validInput(), rates })).not.toEqual([]);
  });

  it('accepts the price bounds 0 and MAX_DELIVERY_PRICE', () => {
    const rates = allRates().map((rate) => ({ ...rate, homePrice: 0, deskPrice: MAX_DELIVERY_PRICE }));

    expect(issuesOf({ ...validInput(), rates })).toEqual([]);
  });

  it('refuses fewer or more rates than wilayas', () => {
    expect(issuesOf({ ...validInput(), rates: allRates().slice(1) })).not.toEqual([]);
    expect(issuesOf({ ...validInput(), rates: [...allRates(), rateOf('16')] })).not.toEqual([]);
  });

  it('refuses a wilaya listed twice', () => {
    const rates = allRates().map((rate, index) => (index === 0 ? rateOf('16') : rate));

    expect(issuesOf({ ...validInput(), rates })).not.toEqual([]);
  });

  it('refuses an unknown wilaya code', () => {
    const rates = allRates().map((rate, index) => (index === 0 ? rateOf('70') : rate));

    expect(issuesOf({ ...validInput(), rates })).not.toEqual([]);
  });

  it('bounds the overweight allowance and rate', () => {
    expect(issuesOf({ ...validInput(), overweightAllowanceKg: MAX_OVERWEIGHT_ALLOWANCE_KG + 1 })).not.toEqual([]);
    expect(issuesOf({ ...validInput(), overweightAllowanceKg: -1 })).not.toEqual([]);
    expect(issuesOf({ ...validInput(), overweightRate: MAX_OVERWEIGHT_RATE + 1 })).not.toEqual([]);
    expect(issuesOf({ ...validInput(), overweightRate: 0.5 })).not.toEqual([]);
  });

  it('reads a missing carrier as no carrier and keeps a sent one for the API to check', () => {
    const withoutCarrier = Object.fromEntries(Object.entries(validInput()).filter(([key]) => key !== 'carrierId'));

    expect(deliveryFeeGroupInputSchema.parse(withoutCarrier).carrierId).toBeNull();
    expect(deliveryFeeGroupInputSchema.parse({ ...validInput(), carrierId: '7' }).carrierId).toBe('7');
  });
});

describe('expectedUpdatedAt, the version a save was read at (issue 360)', () => {
  const at = '2026-11-22T10:00:00.000Z';

  it.each([at, null, undefined])('takes %s on both saves', (expectedUpdatedAt) => {
    expect(deliveryFeeGroupInputSchema.parse({ ...validInput(), expectedUpdatedAt }).expectedUpdatedAt).toBe(
      expectedUpdatedAt,
    );
    expect(
      deliveryFeeCommuneRatesInputSchema.parse({ provinceCode: '16', rows: [], expectedUpdatedAt }).expectedUpdatedAt,
    ).toBe(expectedUpdatedAt);
  });

  it.each(['yesterday', '', 1])('refuses %j as invalid input', (expectedUpdatedAt) => {
    expect(issuesOf({ ...validInput(), expectedUpdatedAt })).toEqual([DELIVERY_PRICING_ERROR_CODES.INVALID_INPUT]);
  });
});

describe('deliveryFeeGroupSchema', () => {
  it('parses a stored group with base prices on each rate', () => {
    const group = {
      ...validInput(),
      id: '1000000000000000001',
      isPlatformDefault: true,
      createdAt: '2026-11-22T10:00:00.000Z',
      updatedAt: '2026-11-22T10:00:00.000Z',
      rates: allRates().map((rate) => ({
        ...rate,
        baseHomePrice: 600,
        baseDeskPrice: 400,
        homeSet: true,
        deskSet: false,
      })),
      communeRates: [
        {
          codeOns: 1601,
          provinceCode: '16',
          homePrice: 450,
          deskPrice: null,
          baseHomePrice: null,
          baseDeskPrice: null,
          deliveryEnabled: null,
          deskEnabled: false,
          homeSet: true,
          deskSet: false,
        },
      ],
    };

    expect(deliveryFeeGroupSchema.parse(group)).toEqual(group);
  });
});

describe('shippingQuoteSchema', () => {
  const resolved = {
    baseFee: 600,
    overweightFee: 100,
    totalFee: 700,
    resolved: true,
    speed: 'standard',
    offeredSpeeds: ['standard'],
    freeShipping: false,
    waivedFee: 0,
    source: 'wilaya',
  };

  it('parses a resolved quote in the data-model shape', () => {
    expect(shippingQuoteSchema.parse(resolved)).toEqual(resolved);
  });

  it('parses an unresolved quote with no speed', () => {
    const unresolved = { ...resolved, baseFee: 0, overweightFee: 0, totalFee: 0, resolved: false, speed: null };

    expect(shippingQuoteSchema.parse({ ...unresolved, offeredSpeeds: [], source: null }).speed).toBeNull();
  });

  it('labels where the price came from: a commune, the wilaya or nowhere (D3125)', () => {
    expect(QUOTE_PRICE_SOURCES).toEqual(['commune', 'wilaya']);
    expect(shippingQuoteSchema.parse({ ...resolved, source: 'commune' }).source).toBe('commune');
    expect(shippingQuoteSchema.safeParse({ ...resolved, source: 'zone' }).success).toBe(false);
    expect(shippingQuoteSchema.safeParse({ ...resolved, source: undefined }).success).toBe(false);
  });

  it('refuses an unknown speed and a negative fee', () => {
    expect(shippingQuoteSchema.safeParse({ ...resolved, speed: 'express' }).success).toBe(false);
    expect(shippingQuoteSchema.safeParse({ ...resolved, totalFee: -1 }).success).toBe(false);
  });
});
