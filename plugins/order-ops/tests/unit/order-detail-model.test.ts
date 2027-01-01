import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { COD_ORDER_STATES, DELIVERY_PILLS, PAYMENT_PILLS, TRACKING_STATUSES } from '@cod/shared';
import { DELIVERY_PILLS as DELIVERY_PILLS_BY_NAME, pillOf } from '../../dashboard/order-detail/model/pills';
import { describe, expect, it } from 'vitest';
import type { StoredEditItem } from '../../domain/edit/cart';
import {
  buyerViewOf,
  discountLinesOf,
  itemViewsOf,
  namedVariantIdsOf,
  pillsOf,
  productIdsWithoutContentsOf,
  totalsOf,
} from '../../domain/detail/read-model';

const item = (over: Partial<StoredEditItem> = {}): StoredEditItem => ({
  variantId: '10',
  productId: '5',
  quantity: 2,
  unitPrice: 1000,
  totalPrice: 2000,
  offerIds: [],
  kind: 'cart',
  originalUnitPrice: 1200,
  giftOfferId: null,
  addonOfferId: null,
  parentVariantId: null,
  contents: null,
  packed: [],
  ...over,
});

describe('totalsOf', () => {
  it('derives the shipping from the total, the discounts and the lines', () => {
    // Arrange
    const order = {
      total: 2450,
      discountTotal: 150,
      shippingPriceSource: 'quote',
      items: [item(), item({ totalPrice: 600, quantity: 1 })],
    } as const;

    // Act
    const totals = totalsOf(order);

    // Assert
    expect(totals).toEqual({
      subtotal: 2600,
      shipping: 0 + 2450 + 150 - 2600,
      shippingPriceSource: 'quote',
      discountTotal: 150,
      total: 2450,
      itemCount: 3,
    });
  });

  it('keeps a typed shipping price source and a free delivery at zero', () => {
    expect(
      totalsOf({
        total: 1850,
        discountTotal: 150,
        shippingPriceSource: 'manual',
        items: [item({ totalPrice: 1850 + 150 })],
      }),
    ).toMatchObject({
      shipping: 0,
      shippingPriceSource: 'manual',
    });
  });
});

describe('the cash an ended order brought in (issue 811)', () => {
  const order = { total: 3_500, discountTotal: 0, shippingPriceSource: 'quote', items: [item()] } as const;

  it.each([2_500, 500, 0])('stands beside the total when it is %i of 3 500', (collected) => {
    expect(totalsOf(order, collected)).toEqual({ ...totalsOf(order), collected });
  });

  it.each([null, 3_500])('is left out when it is %s', (collected) => {
    expect(totalsOf(order, collected)).not.toHaveProperty('collected');
  });
});

describe('itemViewsOf', () => {
  it('names a line from its variant, marks gifts and add-ons, and reads a null kind as a cart line', () => {
    // Arrange
    const names = new Map([['10', { name: 'Blue shirt', sku: 'SH-B' }]]);

    // Act
    const views = itemViewsOf(
      [
        item(),
        item({ variantId: '11', kind: 'gift', unitPrice: 0, totalPrice: 0 }),
        item({ variantId: '12', kind: null }),
      ],
      { names, packProductIds: new Set() },
    );

    // Assert
    expect(views.map(({ name, sku, kind }) => [name, sku, kind])).toEqual([
      ['Blue shirt', 'SH-B', 'cart'],
      [null, null, 'gift'],
      [null, null, 'cart'],
    ]);
    expect(views[0]).toMatchObject({ unitPrice: 1000, lineTotal: 2000, originalUnitPrice: 1200 });
  });
});

describe('which lines are packs', () => {
  it('asks the catalogue only about lines with nothing on record, and takes its word for them', () => {
    const items = [
      item({ variantId: '7', productId: '70' }),
      item({ variantId: '90', productId: '900' }),
      item({ variantId: '91', productId: '910', contents: [{ variantId: '31', quantity: 1 }] }),
      item({ variantId: '92', productId: null }),
    ];

    const views = itemViewsOf(items, { names: new Map(), packProductIds: new Set(['900']) });

    expect(productIdsWithoutContentsOf(items)).toEqual(['70', '900']);
    expect(views.map(({ isPack }) => isPack)).toEqual([false, true, true, false]);
  });
});

describe('the products of a pack', () => {
  it('names each packed product with its units in one pack and its share, and a deleted one without a name', () => {
    // Arrange
    const packed = [
      { variantId: '31', productId: '3', quantity: 1, shareTotal: 1600 },
      { variantId: '41', productId: '4', quantity: 2, shareTotal: 800 },
    ];
    const pack = item({ variantId: '90', packed });

    // Act
    const [view] = itemViewsOf([pack], {
      names: new Map([['31', { name: 'Red shirt', sku: 'SH-R' }]]),
      packProductIds: new Set(),
    });

    // Assert
    expect(namedVariantIdsOf([pack, item({ variantId: '31' })])).toEqual(['90', '31', '41']);
    expect(view?.components).toEqual([
      { ...packed[0], name: 'Red shirt', sku: 'SH-R' },
      { ...packed[1], name: null, sku: null },
    ]);
  });
});

describe('the units a buyer refused', () => {
  const NO_NAMES = { names: new Map(), packProductIds: new Set<string>() };

  it('are told on the line, or on the product of the pack', () => {
    const shirt = { variantId: '31', productId: '3', quantity: 1, shareTotal: 1_600, refusedQuantity: 1 };
    const cap = { variantId: '41', productId: '4', quantity: 1, shareTotal: 400 };

    const [line, pack] = itemViewsOf([item({ refusedQuantity: 1 }), item({ packed: [shirt, cap] })], NO_NAMES);

    expect(line).toMatchObject({ quantity: 2, refusedQuantity: 1 });
    expect(pack).not.toHaveProperty('refusedQuantity');
    expect(pack?.components[0]).toMatchObject({ refusedQuantity: 1 });
    expect(pack?.components[1]).not.toHaveProperty('refusedQuantity');
  });

  it('leave no trace on a line kept whole', () => {
    expect(itemViewsOf([item()], NO_NAMES)[0]).not.toHaveProperty('refusedQuantity');
  });
});

describe('buyerViewOf', () => {
  const buyer = {
    customerName: 'Amina',
    phoneE164: '+213555123456',
    wilayaCode: '16',
    communeOns: '1601',
    address: 'Rue 1',
    deliveryType: 'home',
    buyerNote: null,
  } as const;

  it('shows the phone of an order that is not masked', () => {
    expect(buyerViewOf(buyer, false, null)).toMatchObject({
      name: 'Amina',
      phone: '+213555123456',
      communeOns: '1601',
    });
  });

  it('hides the phone of a masked order and leaves it nowhere in the view', () => {
    expect(JSON.stringify(buyerViewOf(buyer, true, null))).not.toContain('555123456');
    expect(buyerViewOf(buyer, true, null).phone).toBeNull();
  });
});

describe('discountLinesOf', () => {
  it('lists the engine discounts then the manual rows, and skips the manual sum item of the stored JSON', () => {
    // Arrange
    const stored = JSON.stringify([
      { amount: 100, offerId: '7', code: 'WELCOME' },
      { amount: 50, offerId: '8' },
      { amount: 30, kind: 'manual' },
    ]);
    const manual = [{ id: '90', amount: 30, note: 'Loyal', actorId: 3, createdAt: new Date('2026-12-01T10:00:00Z') }];

    // Act
    const lines = discountLinesOf(stored, manual);

    // Assert
    expect(lines).toEqual([
      { kind: 'offer', offerId: '7', code: 'WELCOME', amount: 100 },
      { kind: 'offer', offerId: '8', code: null, amount: 50 },
      { kind: 'manual', id: '90', amount: 30, note: 'Loyal', actorId: '3', createdAt: manual[0]?.createdAt },
    ]);
  });

  it('lists none for an order without stored discounts', () => {
    expect(discountLinesOf(null, [])).toEqual([]);
    expect(discountLinesOf('', [])).toEqual([]);
  });
});

describe('pillsOf', () => {
  it('gives every state a delivery and a payment pill the shared lists name', () => {
    for (const state of COD_ORDER_STATES) {
      const { delivery, payment } = pillsOf(state);
      expect(DELIVERY_PILLS).toContain(delivery);
      expect(PAYMENT_PILLS).toContain(payment);
    }
  });

  it('reads the pills from the parcel and the cash', () => {
    expect(pillsOf('Pending')).toEqual({ delivery: 'not_shipped', payment: 'pending' });
    expect(pillsOf('Shipped')).toEqual({ delivery: 'in_transit', payment: 'pending' });
    expect(pillsOf('PartiallyDelivered')).toEqual({ delivery: 'partially_delivered', payment: 'partially_collected' });
    expect(pillsOf('Delivered')).toEqual({ delivery: 'delivered', payment: 'collected' });
    expect(pillsOf('Returned')).toEqual({ delivery: 'returned', payment: 'not_due' });
    expect(pillsOf('Cancelled')).toEqual({ delivery: 'canceled', payment: 'not_due' });
  });
});

describe('the pills of an order staff recorded something of (D6616)', () => {
  const PARTLY = { acceptanceId: '77', kind: 'partly-accepted', cash: 2_500 } as const;
  const PAID = { acceptanceId: '78', kind: 'paid-on-return', cash: 500 } as const;

  it("say partly delivered and collected, unlike Vendure's own partial delivery", () => {
    const collected = { delivery: 'partially_delivered', payment: 'collected' };

    expect(pillsOf('Delivered', null, PARTLY)).toEqual(collected);
    expect(pillsOf('Delivered', 'delivered', PARTLY)).toEqual(collected);
    expect(pillsOf('PartiallyDelivered').payment).toBe('partially_collected');
  });

  it('keep the delivery of a returned order whose buyer paid something', () => {
    expect(pillsOf('Returned', null, PAID)).toEqual({ delivery: 'returned', payment: 'collected' });
    expect(pillsOf('Returned', 'returned', PAID)).toEqual({ delivery: 'returned', payment: 'collected' });
  });

  it('stay those of any delivered order once staff said that everything was kept', () => {
    const whole = { acceptanceId: '79', kind: 'kept-everything', cash: 3_500 } as const;

    expect(pillsOf('Delivered', 'delivered', whole)).toEqual(pillsOf('Delivered', 'delivered'));
  });

  it('show nothing collected once staff said that the buyer paid nothing', () => {
    const unpaid = { acceptanceId: '79', kind: 'back-unpaid', cash: 0 } as const;

    expect(pillsOf('Returned', 'returned', unpaid)).toEqual({ delivery: 'returned', payment: 'not_due' });
  });
});

describe('the delivery badge of an order with a live parcel (issue 625)', () => {
  it("says the parcel's tracking status, whatever the order's status, and leaves the payment alone", () => {
    expect(pillsOf('Shipped', 'to-desk')).toEqual({ delivery: 'to-desk', payment: 'pending' });
    expect(pillsOf('Cancelled', 'in-transit')).toEqual({ delivery: 'in-transit', payment: 'not_due' });
  });

  it('stays as before without a parcel', () => {
    expect(pillsOf('Shipped', null)).toEqual({ delivery: 'in_transit', payment: 'pending' });
  });

  it.each(['ar', 'en'])("is worded in %s exactly as the shipment card's status, for every status", (language) => {
    const messagesOf = (plugin: string) => {
      const po = readFileSync(join(__dirname, `../../../${plugin}/dashboard/i18n/${language}.po`), 'utf8');
      return new Map([...po.matchAll(/msgid "(.+)"\nmsgstr "(.*)"/g)].map((found) => [found[1], found[2]]));
    };
    const badge = messagesOf('order-ops');
    const card = messagesOf('carriers');

    for (const status of TRACKING_STATUSES) {
      const pill = pillOf(DELIVERY_PILLS_BY_NAME, status);
      expect(badge.get(pill.labelId), status).toBeTruthy();
      expect(badge.get(pill.labelId), status).toBe(card.get(`carriers.tracking-${status}`));
    }
  });
});
