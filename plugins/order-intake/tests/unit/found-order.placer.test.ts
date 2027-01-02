import { type SentOrder, type SentOrderItem, toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { FoundOrderPlacer } from '../../application/found-order.placer';
import { OrderGoodsWriter } from '../../application/order-goods.writer';
import type { NewCodOrder } from '../../domain/cod-order-record';
import type { OriginalOrder } from '../../domain/found-order';
import type { OrderBuildRequest, QuotedLine } from '../../domain/order-build';
import type { NewCodOrderItemComponent } from '../../domain/order-goods';
import { sentItemsOf, sentUnitsOf } from '../../domain/sent-order';
import { A_CONTEXT } from '../support/recording-ports';

const SCOPE = { businessId: toBusinessId('1'), storeId: toStoreId('2') };
const PLACED_AT = new Date('2027-01-01T10:00:00Z');
const item = (change: Partial<SentOrderItem> = {}): SentOrderItem => ({
  ...{ variantId: '31', productId: '3', quantity: 1, unitPrice: 1500, totalPrice: 1500, offerIds: [], kind: 'cart' },
  ...{ originalUnitPrice: 1500, giftOfferId: null, addonOfferId: null, parentVariantId: null, contents: null },
  ...change,
});
const packOf = (variantId: string, quantity: number): SentOrderItem =>
  item({
    ...{ variantId: '40', quantity, totalPrice: 1500 * quantity },
    contents: [{ variantId, quantity: 2, productId: '9', listPrice: 800 }],
  });
const SENT: SentOrder = {
  items: [
    packOf('51', 2),
    packOf('52', 1),
    item({ kind: 'gift', giftOfferId: '7', unitPrice: 0, totalPrice: 0 }),
    item({ kind: 'addon', addonOfferId: '8', parentVariantId: '40', unitPrice: 500, totalPrice: 500, offerIds: ['8'] }),
  ],
  quoteDiscounts: '[{"offerId":"7","amount":300},{"amount":200,"kind":"manual"}]',
  manualDiscounts: [{ amount: 200, actorId: 4 }],
  ...{ discountTotal: 500, hasDiscount: true, shipping: 600, shippingPriceSource: 'manual', total: 5100 },
  ...{ wilayaCode: '16', communeOns: 1601, deliveryType: 'stopdesk' },
};
const ORIGINAL: OriginalOrder = {
  ...{
    id: '100',
    customerId: '11',
    customerName: 'Amina',
    phoneE164: '+213555000001',
    address: '12 rue des Oliviers',
    wilayaCode: '16',
    communeOns: 1601,
    buyerNote: 'Call',
  },
  ...{ assigneeId: '5', channel: 'storefront', source: 'storefront', overweightFeeShown: null, buyerOrdersBefore: 3 },
};

async function placed(original: OriginalOrder = ORIGINAL) {
  const seen = {
    lines: [] as readonly QuotedLine[],
    contents: [] as readonly unknown[],
    components: [] as readonly NewCodOrderItemComponent[],
    request: undefined as OrderBuildRequest | undefined,
    order: undefined as NewCodOrder | undefined,
  };
  let id = 0;
  const done = () => Promise.resolve();
  const placer = new FoundOrderPlacer({
    originals: { find: () => Promise.resolve(original) },
    lines: {
      areAllInStore: () => Promise.resolve(true),
      openOrder: (_ctx, lines) => {
        seen.lines = lines;
        return Promise.resolve('21');
      },
      setContents: (_ctx, _orderId, contents) => {
        seen.contents = contents;
        return done();
      },
    },
    writer: {
      arrangeOrder: (_ctx, orderId, request) => {
        seen.request = request;
        return Promise.resolve({ orderId, totalWithTax: request.total, productIds: {}, productNames: ['Shirt'] });
      },
      ...{ addCodPayment: done, transitionPending: done, setOrderNumber: done },
    },
    goods: new OrderGoodsWriter({
      products: {
        of: (_ctx, variantIds) =>
          variantIds.length === 0 ? Promise.resolve(new Map()) : Promise.reject(new Error("today's pack was read")),
      },
      components: {
        insert: (_ctx, components) => {
          seen.components = components;
          return done();
        },
      },
    }),
    orders: {
      insertOrder: (_ctx, order) => {
        seen.order = order;
        return Promise.resolve('200');
      },
      bumpCounter: done,
    },
    numbers: { next: () => Promise.resolve('#00000009') },
    ids: { next: () => String((id += 1)) },
  });
  const answer = await placer.place(A_CONTEXT, {
    ...{ scope: SCOPE, originalId: '100', sent: SENT, carrierAccountId: '77', placedAt: PLACED_AT },
  });
  return { answer, ...seen };
}

describe('placing the order of a found parcel', () => {
  it('sends Vendure the stored lines, discounts, delivery and total, under the same customer', async () => {
    const { answer, lines, request } = await placed();

    expect(answer).toEqual({ codOrderId: '200', orderId: '21', orderNumber: '#00000009', isStreetLeftOut: false });
    expect(lines).toEqual([
      { variantId: '40', quantity: 2, unitPrice: 1500 },
      { variantId: '40', quantity: 1, unitPrice: 1500 },
      { variantId: '31', quantity: 1, unitPrice: 0, giftOfferId: '7' },
      { variantId: '31', quantity: 1, unitPrice: 500, addon: { offerId: '8', parentVariantId: '40' } },
    ]);
    expect(request).toMatchObject({
      ...{ customerId: '11', shipping: 600, total: 5100, quoteDiscounts: SENT.quoteDiscounts },
      recipient: { name: 'Amina', provinceCode: '16', townOns: '1601', address: '12 rue des Oliviers' },
    });
  });

  it.each([
    ['the commune', { communeOns: 1602 }],
    ['the wilaya', { wilayaCode: '31' }],
  ])('never joins the street of today to the place it was sent to, once %s changed', async (_name, moved) => {
    const { answer, request, order } = await placed({ ...ORIGINAL, ...moved });

    expect(answer.isStreetLeftOut).toBe(true);
    expect(request?.recipient).not.toHaveProperty('address');
    expect(order?.order).toMatchObject({ address: null, wilayaCode: '16', communeOns: 1601 });
  });

  it('has nothing to leave out when the first order has no street', async () => {
    const { answer } = await placed({ ...ORIGINAL, address: null, communeOns: 1602 });

    expect(answer.isStreetLeftOut).toBe(false);
  });

  it('keeps the contents each pack left with, never those of today', async () => {
    const { contents, components } = await placed();

    expect(contents).toEqual([
      { variantId: '51', quantity: 4 },
      { variantId: '52', quantity: 2 },
    ]);
    expect(components).toMatchObject([
      { itemId: '1', variantId: '51', quantity: 4, listPrice: 800, shareTotal: 3000 },
      { itemId: '2', variantId: '52', quantity: 2, listPrice: 800, shareTotal: 1500 },
    ]);
  });

  it('records an order linked to the first one, that used no offer and came from no device', async () => {
    const { order } = await placed();

    expect(order?.order).toMatchObject({
      ...{ foundParcelOfOrderId: '100', status: 'Pending', carrierAccountId: '77', assigneeId: '5' },
      ...{ total: 5100, discountTotal: 500, hasDiscount: true, shippingPriceSource: 'manual', itemCount: 5 },
      ...{ deliveryType: 'stopdesk', phoneE164: '+213555000001', buyerNote: 'Call', createdAt: PLACED_AT },
      ...{ offerIds: [], appliedOffers: [], deviceId: null, attribution: null, quoteHash: null },
    });
    expect(order?.items.map(({ id, kind, unitPrice }) => [id, kind, unitPrice])).toEqual([
      ['1', 'cart', 1500],
      ['2', 'cart', 1500],
      ['3', 'gift', 0],
      ['4', 'addon', 500],
    ]);
  });
});

describe('what a parcel was sent with', () => {
  const stored = { ...item({ variantId: '40', quantity: 2 }), packed: [] };
  const contents = [{ variantId: '51', quantity: 2 }];
  const products = new Map([['51', { productId: '9', listPrice: 800 }]]);

  it('keeps each packed product with its list price, and counts the units of all packs', () => {
    const items = sentItemsOf([{ ...stored, contents }], [{ variantId: '40', contents, products }]);

    expect(items[0]?.contents).toEqual([{ variantId: '51', quantity: 2, productId: '9', listPrice: 800 }]);
    expect(sentUnitsOf({ items })).toEqual([
      { variantId: '40', quantity: 2 },
      { variantId: '51', quantity: 4 },
    ]);
  });

  it('throws rather than keep a pack whose product is not known', () => {
    expect(() => sentItemsOf([{ ...stored, contents }], [])).toThrow('packed variant 51');
  });
});
