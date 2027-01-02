import { cartLineKeyOf } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  addedUnitsOf,
  gainingVariantsOf,
  editedCartOf,
  itemsOf,
  lineChangesOf,
  quantitiesOf,
  quoteRequestOf,
  stockChangeOf,
  storedCartOf,
  stockKeyOf,
  touchedVariantsOf,
  vendureLinesOf,
} from '../../domain/edit/cart';
import { anItem, BUYER } from '../fakes/edit-fakes';
import { aQuoteLine } from '../fakes/quote-fakes';

const cart = (variantId: string, quantity: number, isPackContent = false) => ({
  variantId,
  isPackContent,
  giftOfferId: null,
  addonOfferId: null,
  parentVariantId: null,
  quantity,
});
const line = { variantId: '7', giftOfferId: null, addonOfferId: null, parentVariantId: null };

describe('the edit cart (D4302, #353)', () => {
  it('keeps a gift, and add-ons of one offer under two parents, apart from a cart line of the same variant', () => {
    // Act
    const keys = [
      cartLineKeyOf(line),
      cartLineKeyOf({ ...line, giftOfferId: '501' }),
      cartLineKeyOf({ ...line, addonOfferId: '502', parentVariantId: '8' }),
      cartLineKeyOf({ ...line, addonOfferId: '502', parentVariantId: '9' }),
    ];

    // Assert
    expect(new Set(keys).size).toBe(4);
  });

  it('rebuilds the stored cart with gift units folded into their variant and add-on rows as add-ons', () => {
    // Arrange
    const items = [
      anItem('7', 2, 2_500),
      anItem('7', 1, 0, { kind: 'gift', giftOfferId: '501' }),
      anItem('8', 1, 300, { kind: 'addon', addonOfferId: '502', parentVariantId: '7' }),
    ];

    // Act
    const stored = storedCartOf(items);

    // Assert
    expect(stored).toEqual({
      lines: [{ variantId: '7', quantity: 3, contents: null }],
      addons: [{ offerId: '502', variantId: '8', quantity: 1 }],
    });
    expect([...quantitiesOf(stored)]).toEqual([
      ['7', 3],
      ['8', 1],
    ]);
  });

  it('takes the agent lines (a variant sent twice counted once) and drops only the add-ons asked', () => {
    // Arrange
    const stored = {
      lines: [{ variantId: '7', quantity: 1, contents: null }],
      addons: [
        { offerId: '502', variantId: '8', quantity: 1 },
        { offerId: '503', variantId: '9', quantity: 1 },
      ],
    };

    // Act
    const edited = editedCartOf(stored, {
      lines: [
        { variantId: '7', quantity: 2 },
        { variantId: '7', quantity: 1 },
      ],
      removeAddonOfferIds: ['503'],
    });

    // Assert
    expect(edited).toEqual({
      lines: [{ variantId: '7', quantity: 3, contents: null }],
      addons: [{ offerId: '502', variantId: '8', quantity: 1 }],
    });
  });

  it('keeps two contents of one pack two lines, adds up the same one, and counts the packs together', () => {
    // Arrange
    const [red, blue] = ['31', '32'].map((variantId) => ({
      variantId: '90',
      quantity: 1,
      contents: [{ variantId, quantity: 1 }],
    }));
    const lines = [red, blue, red].flatMap((sent) => sent ?? []);

    // Act
    const edited = editedCartOf({ lines: [], addons: [] }, { lines });

    // Assert
    expect(edited.lines).toEqual([{ ...red, quantity: 2 }, blue]);
    expect([...quantitiesOf(edited)]).toEqual([['90', 3]]);
    expect(quoteRequestOf(edited, BUYER, 'storefront', []).lines).toEqual(edited.lines);
  });

  it('builds the quote request from the cart, the buyer destination, the order channel and its codes', () => {
    // Act
    const request = quoteRequestOf(
      {
        lines: [{ variantId: '7', quantity: 2, contents: null }],
        addons: [{ offerId: '502', variantId: '8', quantity: 1 }],
      },
      { ...BUYER, deliveryType: 'stopdesk' },
      'storefront',
      ['SALE10'],
    );

    // Assert
    expect(request).toEqual({
      channel: 'storefront',
      lines: [{ variantId: '7', quantity: 2 }],
      destination: { provinceCode: '16', townOns: '1601', stopdesk: true },
      phone: BUYER.phoneE164,
      codes: ['SALE10'],
      addons: [{ offerId: '502', variantId: '8', quantity: 1 }],
    });
  });

  it('sends a dropped line to 0 and a new one from 0, leaving unchanged lines out', () => {
    // Arrange
    const held = [cart('7', 2), cart('8', 1), cart('9', 1)];
    const target = [cart('7', 2), cart('9', 3), cart('10', 1)];

    // Act
    const changes = lineChangesOf(held, target);

    // Assert
    expect(changes.map(({ variantId, from, to }) => `${variantId}:${String(from)}>${String(to)}`)).toEqual([
      '8:1>0',
      '9:1>3',
      '10:0>1',
    ]);
  });

  it('counts the units a variant gains net of what its other lines give up', () => {
    // Arrange
    const changes = lineChangesOf(
      [cart('7', 3), { ...cart('7', 0), giftOfferId: '501' }],
      [cart('7', 2), { ...cart('7', 1), giftOfferId: '501' }, cart('8', 2)],
    );

    // Act
    const added = addedUnitsOf(changes);

    // Assert
    expect([...added]).toEqual([['8', 2]]);
  });

  it('touches the variants whose units an edit takes or gives back', () => {
    const changes = lineChangesOf([cart('7', 3), cart('9', 1)], [cart('8', 2), cart('9', 1)]);

    const touched = touchedVariantsOf(changes);

    expect(touched).toEqual(['7', '8']);
  });

  it('checks the stock of units a short-allocated line cannot give back', () => {
    // Arrange: the cart line holds 3 units but only 1 allocated; its 2 cut units move to the gift line.
    const changes = lineChangesOf([cart('7', 3)], [cart('7', 1), { ...cart('7', 2), giftOfferId: '501' }]);

    // Act
    const capped = changes.map((change) => stockChangeOf(change, change.giftOfferId === null ? 1 : 0));

    // Assert
    expect(capped.map(({ from, to }) => `${String(from)}>${String(to)}`)).toEqual(['2>1', '0>2']);
    expect([...addedUnitsOf(capped)]).toEqual([['7', 1]]);
  });

  it('names a variant one line of which gains what another gives back', () => {
    const gift = { ...cart('7', 1), giftOfferId: '501' };

    const changes = lineChangesOf([cart('7', 2), cart('8', 1)], [cart('7', 1), gift]);

    expect(addedUnitsOf(changes).get('7') ?? 0).toBe(0);
    expect([...gainingVariantsOf(changes)]).toEqual(['7']);
  });

  it('holds two contents of one pack as one Vendure line, and a gifted pack apart (D6704)', () => {
    // Arrange
    const inside = (variantId: string) => ({ contents: [{ variantId, quantity: 1 }] });
    const items = [
      anItem('90', 2, 2_400, inside('31')),
      anItem('90', 1, 2_400, inside('32')),
      anItem('90', 1, 0, { ...inside('32'), giftOfferId: '501' }),
    ];

    // Act
    const lines = vendureLinesOf(items, []);

    // Assert
    expect(lines.map((held) => [stockKeyOf(held), held.quantity, held.unitPrice])).toEqual([
      ['cart:90', 3, 2_400],
      ['gift:501:90', 1, 0],
    ]);
  });

  it('keeps the products of the packs apart from the same product sold alone (D6708)', () => {
    // Act
    const lines = vendureLinesOf([anItem('31', 1, 2_000)], [{ variantId: '31', quantity: 2 }]);

    // Assert
    expect(lines.map((held) => [stockKeyOf(held), held.quantity, held.unitPrice])).toEqual([
      ['cart:31', 1, 2_000],
      ['content:31', 2, 0],
    ]);
  });

  it('moves a product by the net of all packs: one more red one leaves the blue one alone', () => {
    // Arrange
    const held = [cart('90', 2), cart('31', 1, true), cart('32', 1, true)];
    const items = [
      anItem('90', 2, 2_400, { contents: [{ variantId: '31', quantity: 1 }] }),
      anItem('90', 1, 2_400, { contents: [{ variantId: '32', quantity: 1 }] }),
    ];
    const contents = [
      { variantId: '31', quantity: 2 },
      { variantId: '32', quantity: 1 },
    ];

    // Act
    const changes = lineChangesOf(held, vendureLinesOf(items, contents));

    // Assert
    expect(changes.map((change) => [stockKeyOf(change), change.from, change.to])).toEqual([
      ['cart:90', 2, 3],
      ['content:31', 1, 2],
    ]);
  });

  it('needs no more of a product that moves out of a pack to be sold alone', () => {
    // Act
    const changes = lineChangesOf([cart('90', 1), cart('31', 1, true)], [cart('31', 1)]);

    // Assert
    expect(addedUnitsOf(changes).get('31') ?? 0).toBe(0);
    expect(touchedVariantsOf(changes)).toEqual(['90', '31']);
  });

  it('gives the priced lines their contents back, a gifted pack last (D6703)', () => {
    // Arrange
    const [red, blue] = [[{ variantId: '31', quantity: 1 }], [{ variantId: '32', quantity: 1 }]];
    const edited = [
      { variantId: '90', quantity: 1, contents: red },
      { variantId: '90', quantity: 2, contents: blue },
    ];

    // Act
    const items = itemsOf([aQuoteLine('90', 2, 2_400), aQuoteLine('90', 1, 0, { giftOf: '501' })], edited);

    // Assert
    expect(items.map(({ kind, quantity, totalPrice, contents }) => [kind, quantity, totalPrice, contents])).toEqual([
      ['cart', 1, 2_400, red],
      ['cart', 1, 2_400, blue],
      ['gift', 1, 0, blue],
    ]);
  });

  it('maps the engine lines to read-model rows by kind', () => {
    // Arrange
    const lines = [
      aQuoteLine('7', 2, 2_250, {
        discounts: [{ offerId: '500', kind: 'quantity', amount: 500 }],
        originalPrice: 2_500,
      }),
      aQuoteLine('7', 1, 0, { giftOf: '501' }),
      aQuoteLine('8', 1, 300, { addonOf: '502', parentVariantId: '7' }),
    ];

    // Act
    const items = itemsOf(lines, [{ variantId: '7', quantity: 3, contents: null }]);

    // Assert
    expect(items.map(cartLineKeyOf)).toEqual(['cart:7', 'gift:501:7', 'addon:502:8:7']);
    expect(items[2]).toMatchObject({ parentVariantId: '7', unitPrice: 300, quantity: 1 });
    expect(items.map(({ kind, offerIds, originalUnitPrice }) => ({ kind, offerIds, originalUnitPrice }))).toEqual([
      { kind: 'cart', offerIds: ['500'], originalUnitPrice: 2_500 },
      { kind: 'gift', offerIds: [], originalUnitPrice: 0 },
      { kind: 'addon', offerIds: ['502'], originalUnitPrice: null },
    ]);
  });
});
