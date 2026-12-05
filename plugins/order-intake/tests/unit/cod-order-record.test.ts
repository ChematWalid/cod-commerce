import { toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { type CodOrderSource, newCodOrderOf, riskReasonsOf } from '../../domain/cod-order-record';
import { aDraft, aVerifiedToken } from '../support/intake-fixtures';

const SCOPE = { businessId: toBusinessId('4100000000000000001'), storeId: toStoreId('4200000000000000001') };
const CLIENT = aDraft().orderClient;

/** A cart line at a tier price, a gift line and an add-on line riding with the cart line: 2·3000 + 0 + 900 + 500. */
const MIXED_TOKEN = aVerifiedToken({
  total: 7_400,
  lines: [
    { variantId: '7', quantity: 2, unitPrice: 3_000, originalPrice: 3_500, offerIds: ['61'] },
    { variantId: '8', quantity: 1, unitPrice: 0, originalPrice: 1_200, offerIds: ['62'], giftOfferId: '62' },
  ],
  addons: [
    { variantId: '9', quantity: 1, unitPrice: 900, offerIds: ['63'], addon: { offerId: '63', parentVariantId: '7' } },
  ],
});

const aSource = (overrides: Partial<CodOrderSource> = {}): CodOrderSource => ({
  scope: SCOPE,
  orderId: '21',
  orderNumber: '#00000001',
  quoteHash: 'a'.repeat(64),
  token: aVerifiedToken(),
  draft: aDraft(),
  channel: 'storefront',
  signals: [],
  buyerOrdersBefore: 0,
  receivedAt: new Date('2026-11-28T12:00:00Z'),
  productIds: {},
  ...overrides,
});

describe('the read model of a placed order (#352, #353)', () => {
  it('keeps the product of each line, and null for a variant whose product is unknown', () => {
    // Arrange
    const source = aSource({ token: MIXED_TOKEN, productIds: { '7': '71', '9': '73' } });

    // Act
    const { items } = newCodOrderOf(source);

    // Assert
    expect(items.map((item) => item.productId)).toEqual(['71', null, '73']);
  });

  it('keeps the buyer note, the address as typed and the overweight fee the form showed', () => {
    // Arrange
    const orderClient = { ...CLIENT, address: '12 rue des Oliviers', note: 'Call before 5 pm' };
    const source = aSource({ draft: aDraft({ orderClient, overweightFeeShown: 150 }) });

    // Act
    const { order } = newCodOrderOf(source);

    // Assert
    expect(order).toMatchObject({
      address: '12 rue des Oliviers',
      buyerNote: 'Call before 5 pm',
      overweightFeeShown: 150,
    });
  });

  it('stores no address and no note when the buyer gave none, never the commune code', () => {
    // Arrange
    const source = aSource({ draft: aDraft({ orderClient: CLIENT }) });

    // Act
    const { order } = newCodOrderOf(source);

    // Assert
    expect(order).toMatchObject({ address: null, buyerNote: null, overweightFeeShown: 0 });
  });

  it('keeps each line kind, list price, gift offer and add-on identity from the token', () => {
    // Arrange
    const source = aSource({ token: MIXED_TOKEN });

    // Act
    const { items } = newCodOrderOf(source);

    // Assert
    const facts = items.map(
      ({ variantId, kind, unitPrice, totalPrice, originalUnitPrice, giftOfferId, addonOfferId, parentVariantId }) => ({
        variantId,
        kind,
        unitPrice,
        totalPrice,
        originalUnitPrice,
        giftOfferId,
        addonOfferId,
        parentVariantId,
      }),
    );
    expect(facts).toEqual([
      {
        variantId: '7',
        kind: 'cart',
        unitPrice: 3_000,
        totalPrice: 6_000,
        originalUnitPrice: 3_500,
        giftOfferId: null,
        addonOfferId: null,
        parentVariantId: null,
      },
      {
        variantId: '8',
        kind: 'gift',
        unitPrice: 0,
        totalPrice: 0,
        originalUnitPrice: 1_200,
        giftOfferId: '62',
        addonOfferId: null,
        parentVariantId: null,
      },
      {
        variantId: '9',
        kind: 'addon',
        unitPrice: 900,
        totalPrice: 900,
        originalUnitPrice: null,
        giftOfferId: null,
        addonOfferId: '63',
        parentVariantId: '7',
      },
    ]);
  });

  it('keeps an any-order add-on without a parent variant', () => {
    // Arrange
    const token = aVerifiedToken({
      total: 4_900,
      addons: [
        {
          variantId: '9',
          quantity: 1,
          unitPrice: 900,
          offerIds: ['63'],
          addon: { offerId: '63', parentVariantId: null },
        },
      ],
    });

    // Act
    const { items } = newCodOrderOf(aSource({ token }));

    // Assert
    expect(items[1]).toMatchObject({ kind: 'addon', addonOfferId: '63', parentVariantId: null, offerIds: ['63'] });
  });
});

describe('the suspicious flag on a placed order (D4605)', () => {
  it('names each rule reason by its rule, and any other reason by its code', () => {
    // Act
    const reasons = riskReasonsOf([
      { code: 'RULE', params: { ruleId: '7300000000000000001' } },
      { code: 'JUNK_PHONE', params: { distinctDigits: 1 } },
    ]);

    // Assert
    expect(reasons).toEqual(['RULE:7300000000000000001', 'JUNK_PHONE']);
  });

  it('records the risk level and its reasons when the gate flagged the order', () => {
    // Arrange
    const risk = { level: 'suspicious' as const, reasons: [{ code: 'RULE' as const, params: { ruleId: '73' } }] };

    // Act
    const { order } = newCodOrderOf(aSource({ risk }));

    // Assert
    expect(order).toMatchObject({ riskLevel: 'suspicious', riskReasons: ['RULE:73'] });
  });

  it('records no risk when the gate accepted the order plainly', () => {
    // Act
    const { order } = newCodOrderOf(aSource());

    // Assert
    expect(order).toMatchObject({ riskLevel: null, riskReasons: null });
  });
});
