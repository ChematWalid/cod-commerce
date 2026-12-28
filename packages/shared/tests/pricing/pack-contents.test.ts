import { describe, expect, it } from 'vitest';
import {
  type CartLineFacts,
  cartLineKeyOf,
  cartLineOf,
  dashboardOrderLineSchema,
  MAX_ORDER_PACKED_PRODUCTS,
  MAX_ORDER_UNITS,
  ORDER_PLACEMENT_CODES,
  orderSizeLimitOf,
  orderSizeReasonOf,
  PACK_MAX_COMPONENTS,
  PACK_MAX_QUANTITY,
  packContentsSchema,
  quoteLineOf,
  quoteRequestSchema,
  withContentsOf,
} from '../../src';

const RED = [{ variantId: '31', quantity: 1 }];
const BLUE = [{ variantId: '32', quantity: 1 }];
const PACK = '90';

const oneOfEach = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ variantId: String(index + 1), quantity: 1 }));

const inCart = (contents: CartLineFacts['contents'], quantity = 1, variantId = PACK): CartLineFacts => ({
  variantId,
  quantity,
  contents,
});

describe('packContentsSchema', () => {
  it('sorts the units by variant id as numbers', () => {
    const parsed = packContentsSchema.parse([
      { variantId: '100', quantity: 1 },
      { variantId: '9', quantity: 2 },
    ]);

    expect(parsed).toEqual([
      { variantId: '9', quantity: 2 },
      { variantId: '100', quantity: 1 },
    ]);
  });

  it.each([
    ['nothing', []],
    ['a variant twice', [...RED, ...RED]],
    ['zero units', [{ variantId: '31', quantity: 0 }]],
    ['half a unit', [{ variantId: '31', quantity: 1.5 }]],
    ['more units than a pack holds', [{ variantId: '31', quantity: PACK_MAX_COMPONENTS * PACK_MAX_QUANTITY + 1 }]],
    ['an id that is no variant id', [{ variantId: '031', quantity: 1 }]],
    ['more products than the packs of an order hold', oneOfEach(MAX_ORDER_PACKED_PRODUCTS + 1)],
  ])('refuses %s', (_name, contents) => {
    expect(packContentsSchema.safeParse(contents).success).toBe(false);
  });

  it('takes twelve socks in twelve sizes: one place of a pack may hold a variant per unit', () => {
    expect(packContentsSchema.parse(oneOfEach(12))).toEqual(oneOfEach(12));
  });

  it('may come back null on a dashboard line, as a prefill sends it', () => {
    expect(dashboardOrderLineSchema.parse({ variantId: '7', quantity: 1, contents: null }).contents).toBeNull();
  });

  it('rides on the lines of a quote request and of a dashboard order', () => {
    const line = { variantId: PACK, quantity: 1, contents: RED };

    expect(quoteRequestSchema.parse({ channel: 'storefront', lines: [line] }).lines).toEqual([line]);
    expect(dashboardOrderLineSchema.parse(line)).toEqual(line);
  });
});

describe('acceptedContents', () => {
  const accepted = { acceptedContents: [{ variantId: PACK, contents: RED }] };

  it('is stripped from a quote request', () => {
    const request = { channel: 'storefront', lines: [{ variantId: PACK, quantity: 1, ...accepted }], ...accepted };

    expect(quoteRequestSchema.parse(request)).toEqual({
      channel: 'storefront',
      lines: [{ variantId: PACK, quantity: 1 }],
      addons: [],
    });
  });

  it('is refused on a dashboard line', () => {
    expect(dashboardOrderLineSchema.safeParse({ variantId: PACK, quantity: 1, ...accepted }).success).toBe(false);
  });
});

describe('cartLineOf and quoteLineOf', () => {
  it('carry the contents both ways and leave them out of a request when there are none', () => {
    expect(quoteLineOf(cartLineOf({ variantId: PACK, quantity: 2, contents: RED }))).toEqual({
      variantId: PACK,
      quantity: 2,
      contents: RED,
    });
    expect(cartLineOf({ variantId: '7', quantity: 1 })).toEqual({ variantId: '7', quantity: 1, contents: null });
    expect(quoteLineOf(cartLineOf({ variantId: '7', quantity: 1 }))).toStrictEqual({ variantId: '7', quantity: 1 });
  });
});

describe('cartLineKeyOf', () => {
  it('keeps the key an order edit gives a line without contents', () => {
    const line = { variantId: '7', giftOfferId: null, addonOfferId: null, parentVariantId: null, contents: null };

    expect(cartLineKeyOf(line)).toBe('cart:7');
    expect(cartLineKeyOf({ ...line, giftOfferId: '70' })).toBe('gift:70:7');
    expect(cartLineKeyOf({ ...line, addonOfferId: '80', parentVariantId: '6' })).toBe('addon:80:7:6');
    expect(cartLineKeyOf({ ...line, addonOfferId: '80' })).toBe('addon:80:7:');
  });

  it('tells packs apart by their contents, in any order', () => {
    const both = [...RED, ...BLUE];

    expect(cartLineKeyOf(inCart(both))).toBe(cartLineKeyOf(inCart([...both].reverse())));
    expect(new Set([null, RED, BLUE, both].map((contents) => cartLineKeyOf(inCart(contents)))).size).toBe(4);
  });
});

describe('withContentsOf', () => {
  it('hands the contents out in cart order, paid units first and gifts last', () => {
    const gift = { variantId: PACK, quantity: 1, unitPrice: 0, giftOfferId: '70' };
    const paid = { variantId: PACK, quantity: 1, unitPrice: 2_400 };

    expect(withContentsOf([gift, paid], [inCart(RED), inCart(BLUE)])).toEqual([
      { ...gift, contents: BLUE },
      { ...paid, contents: RED },
    ]);
  });

  it('splits a line with two different contents at the same unit price', () => {
    const line = { variantId: PACK, quantity: 3, unitPrice: 2_000, totalPrice: 6_000 };

    expect(withContentsOf([line], [inCart(RED), inCart(BLUE), inCart(RED)])).toEqual([
      { ...line, quantity: 2, totalPrice: 4_000, contents: RED },
      { ...line, quantity: 1, totalPrice: 2_000, contents: BLUE },
    ]);
  });

  it('keeps every unit and every price', () => {
    const lines = [
      { variantId: PACK, quantity: 4, unitPrice: 2_000 },
      { variantId: '7', quantity: 2, unitPrice: 900 },
      { variantId: PACK, quantity: 2, unitPrice: 0, giftOfferId: '70' },
      { variantId: PACK, quantity: 1, unitPrice: 500, giftOfferId: '71' },
    ];
    const worth = (priced: readonly { quantity: number; unitPrice: number }[]) =>
      priced.reduce((sum, { quantity, unitPrice }) => sum + quantity * unitPrice, 0);

    const handedOut = withContentsOf(lines, [inCart(RED, 5), inCart(null, 2, '7'), inCart(BLUE, 2)]);

    expect(worth(handedOut)).toBe(worth(lines));
    expect(
      handedOut.map(({ quantity, unitPrice, contents }) => [quantity, unitPrice, contents?.[0]?.variantId]),
    ).toEqual([
      [4, 2_000, '31'],
      [2, 900, undefined],
      [1, 0, '31'],
      [1, 0, '32'],
      [1, 500, '32'],
    ]);
  });

  it('leaves the cart to the cart lines when an add-on sells the same variant', () => {
    const addon = { variantId: '7', quantity: 1, unitPrice: 100, addonOfferId: '80' };
    const line = { variantId: '7', quantity: 1, unitPrice: 900 };

    expect(withContentsOf([addon, line], [inCart(null, 1, '7')])).toEqual([
      { ...addon, contents: null },
      { ...line, contents: null },
    ]);
  });

  it('refuses priced units the cart does not hold', () => {
    expect(() => withContentsOf([{ variantId: PACK, quantity: 2, unitPrice: 1 }], [inCart(RED)])).toThrow(PACK);
  });
});

describe('orderSizeReasonOf', () => {
  const tooMany = { variantId: '7', reason: 'too-many-units' } as const;
  const tooVaried = { variantId: PACK, reason: 'too-many-products' } as const;

  it.each([
    ['it holds too many units', [tooMany], 'too-many-units'],
    ['its packs hold too many products', [tooVaried], 'too-many-products'],
    ['a pack is wrong too', [tooMany, { variantId: PACK, reason: 'pack-changed' } as const], null],
    ['nothing is wrong', [], null],
  ])('tells an order too large from a pack that does not fit: %s', (_name, problems, reason) => {
    expect(orderSizeReasonOf(problems)).toBe(reason);
  });
});

describe('orderSizeLimitOf', () => {
  it('gives each size refusal its number, and no other code one', () => {
    const { TOO_MANY_UNITS, TOO_MANY_PRODUCTS, PACK_REFUSED } = ORDER_PLACEMENT_CODES;

    expect([TOO_MANY_UNITS, TOO_MANY_PRODUCTS, PACK_REFUSED].map(orderSizeLimitOf)).toEqual([
      MAX_ORDER_UNITS,
      MAX_ORDER_PACKED_PRODUCTS,
      undefined,
    ]);
  });
});
