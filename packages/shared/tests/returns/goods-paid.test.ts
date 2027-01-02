import { describe, expect, it } from 'vitest';
import {
  acceptedTotalOf,
  type CollectedCashFacts,
  goodsPaidOf,
  goodsShareOf,
  NOTHING_GIVEN,
  type PaidItem,
  paidSplitOf,
} from '../../src';

const AT = new Date('2026-12-23T10:00:00Z');
const item = (id: string, quantity: number, total: number, acceptedQuantity: number | null = null): PaidItem => ({
  ...{ id, variantId: `v${id}`, quantity, total, acceptedQuantity },
});
const unit = (id: string, quantity = 1) => ({ id, quantity });

describe('how a payment splits into goods and delivery (D6345)', () => {
  it.each([
    [2_500, 2_000, 2_000, 500],
    [2_000, 2_000, 2_000, 0],
    [2_200, 2_000, 2_000, 200],
    [300, 2_000, 300, 0],
    [3_000, 2_000, 2_500, 500],
    [2_000, 0, 1_500, 500],
    [300, 0, 0, 300],
    [0, 2_000, 0, 0],
  ])('%i paid for %i of kept goods and 500 of delivery', (paid, keptGoods, goods, delivery) => {
    expect(paidSplitOf(paid, 500, keptGoods)).toEqual({ goods, delivery });
  });
});

describe('what the accepted goods and the delivery come to', () => {
  const ORDER = { total: 5_000, shippingPrice: 500 };

  it('is the whole order when nothing was refused', () => {
    expect(acceptedTotalOf(ORDER, [item('1', 1, 2_000), item('2', 1, 2_500)])).toBe(5_000);
  });

  it.each([
    [[item('1', 1, 2_000), item('2', 1, 2_500, 0)], 2_500],
    [[item('1', 1, 4_000), item('2', 1, 500, 0)], 4_500],
    [[item('1', 1, 2_500), item('2', 1, 2_000, 0)], 3_000],
    [[item('1', 2, 5_000, 1)], 2_750],
    [[item('1', 1, 0, 0), item('2', 1, 0)], 500],
  ])('counts the goods after discounts, by worth: %j', (items, total) => {
    const goods = items.reduce((sum, line) => sum + line.total, 0);
    const discount = goods === 5_000 ? 500 : 0;

    expect(acceptedTotalOf({ total: goods - discount + 500, shippingPrice: 500 }, items)).toBe(total);
  });
});

describe('what the buyer paid for the goods', () => {
  const PAID = {
    ...{ status: 'Delivered', deliveredAt: AT, returnedAt: null, lostAt: null, exchangeCredit: null },
    ...{ acceptedTotal: null, returnedCash: null, total: 5_000, shippingPrice: 500, keptGoods: 4_500 },
    isCreditPaid: true,
  } as const;
  const EXCHANGE = { ...PAID, total: 2_500, keptGoods: 2_000, exchangeCredit: 3_000 };

  it.each<[string, (CollectedCashFacts & typeof PAID) | object, number]>([
    ['everything kept', PAID, 4_500],
    ['partly accepted', { ...PAID, acceptedTotal: 2_500, keptGoods: 2_000 }, 2_000],
    ['less cash than the goods are worth', { ...PAID, total: 2_500, acceptedTotal: 300, keptGoods: 2_000 }, 300],
    ['an exchange paid with its credit', EXCHANGE, 2_000],
    ['an exchange whose original never arrived', { ...EXCHANGE, isCreditPaid: false }, 0],
    ['an exchange paid in cash only', { ...EXCHANGE, total: 5_000, isCreditPaid: false }, 1_500],
    ['an exchange partly accepted', { ...EXCHANGE, total: 5_000, acceptedTotal: 2_500 }, 2_000],
    ['a parcel refused by a buyer who paid', { ...PAID, deliveredAt: null, returnedAt: AT, returnedCash: 500 }, 0],
  ])('%s', (_case, order, goods) => {
    expect(goodsPaidOf(order as Parameters<typeof goodsPaidOf>[0])).toBe(goods);
  });
});

describe('the share of goods given back (D5319, D6344)', () => {
  const PAID = item('1', 2, 3_000);
  const OTHER = item('2', 1, 1_000);
  const GIFT = item('3', 1, 0);
  const items = [PAID, OTHER, GIFT];
  const everything = [unit('1', 2), unit('2'), unit('3')];

  /** Gives back `parts` one after the other. */
  const inTurn = (
    goodsPaid: number,
    lines: readonly PaidItem[],
    parts: readonly (readonly ReturnType<typeof unit>[])[],
  ) => {
    let before = NOTHING_GIVEN;
    return parts.map((units) => {
      const amount = goodsShareOf(goodsPaid, lines, units, before);
      before = { units: [...before.units, ...units], amount: before.amount + amount };
      return amount;
    });
  };

  it('is their price after line offers when the order had no other discount', () => {
    expect(goodsShareOf(4_000, items, [unit('1', 2)], NOTHING_GIVEN)).toBe(3_000);
    expect(goodsShareOf(4_000, items, [unit('1'), unit('2')], NOTHING_GIVEN)).toBe(2_500);
  });

  it('takes off their share of the order-wide discounts, rounded down', () => {
    expect(goodsShareOf(4_000 - 333, items, [unit('1')], NOTHING_GIVEN)).toBe(1_375);
  });

  it('is exactly what was paid for the goods when everything comes back', () => {
    for (const paid of [4_000, 3_999, 3_667, 1, 0]) {
      expect(goodsShareOf(paid, items, everything, NOTHING_GIVEN)).toBe(paid);
    }
  });

  it('is 0 for a gift, for no goods, and for goods all worth nothing', () => {
    expect(goodsShareOf(3_667, items, [unit('3')], NOTHING_GIVEN)).toBe(0);
    expect(goodsShareOf(0, [GIFT], [unit('3')], NOTHING_GIVEN)).toBe(0);
    expect(goodsShareOf(0, [], [], NOTHING_GIVEN)).toBe(0);
  });

  it('adds up to exactly the whole in parts, whatever the discount', () => {
    const parts = [[unit('1')], [unit('1')], [unit('2')], [unit('3')]];
    for (let paid = 0; paid <= 4_000; paid += 7) {
      expect(inTurn(paid, items, parts).reduce((sum, amount) => sum + amount, 0)).toBe(paid);
    }
  });

  it('stays exact where the product of two amounts passes what a number holds', () => {
    const large = [item('1', 3, 2_100_000_003)];
    expect(goodsShareOf(2_100_000_002, large, [unit('1', 3)], NOTHING_GIVEN)).toBe(2_100_000_002);
  });

  it('shares a short payment over what was kept', () => {
    const two = [item('1', 1, 1_000), item('2', 1, 1_000)];
    const { goods } = paidSplitOf(1_700, 500, 2_000);

    expect(inTurn(goods, two, [[unit('1')], [unit('2')]])).toEqual([850, 850]);
  });

  it('gives the one unit accepted of two all that was paid for it, and a refused one nothing', () => {
    const line = [item('1', 2, 3_000, 1)];

    expect(inTurn(2_000, line, [[unit('1')], [unit('1')]])).toEqual([2_000, 0]);
    expect(goodsShareOf(0, [item('1', 2, 3_000, 0)], [unit('1')], NOTHING_GIVEN)).toBe(0);
  });

  it('gives nothing for a gift even when less than the share was given before', () => {
    const before = { units: [unit('1')], amount: 100 };

    expect(goodsShareOf(4_000, items, [unit('3')], before)).toBe(0);
  });

  const SHIRT_AND_CAP = [item('s', 1, 1_600), item('c', 1, 800)];
  const CAPS = [item('c', 3, 100)];

  it.each([
    {
      name: 'the cap, then the shirt',
      paid: 2_400,
      lines: SHIRT_AND_CAP,
      back: [unit('c'), unit('s')],
      amounts: [800, 1_600],
    },
    {
      name: 'the shirt, then the cap',
      paid: 2_400,
      lines: SHIRT_AND_CAP,
      back: [unit('s'), unit('c')],
      amounts: [1_600, 800],
    },
    {
      name: 'three caps one by one',
      paid: 100,
      lines: CAPS,
      back: [unit('c'), unit('c'), unit('c')],
      amounts: [33, 33, 34],
    },
    { name: 'one cap, then two', paid: 100, lines: CAPS, back: [unit('c'), unit('c', 2)], amounts: [33, 67] },
    { name: 'two caps, then one', paid: 100, lines: CAPS, back: [unit('c', 2), unit('c')], amounts: [66, 34] },
    {
      name: 'two caps kept of three',
      paid: 66,
      lines: [item('c', 3, 100, 2)],
      back: [unit('c'), unit('c')],
      amounts: [33, 33],
    },
    {
      name: 'three caps paid 90',
      paid: 90,
      lines: CAPS,
      back: [unit('c'), unit('c'), unit('c')],
      amounts: [29, 30, 31],
    },
    {
      name: 'a pack worth nothing',
      paid: 0,
      lines: [item('c', 3, 0)],
      back: [unit('c'), unit('c', 2)],
      amounts: [0, 0],
    },
  ])('shares a pack by its products: $name', ({ paid, lines, back, amounts }) => {
    const parts = back.map((units) => [units]);

    expect(inTurn(paid, lines, parts)).toEqual(amounts);
  });

  it('adds up to what was paid for packs and lines together, however they are split over returns', () => {
    const lines = [item('s', 1, 1_600), item('c', 1, 800), item('m', 3, 100), item('1', 2, 2_002)];
    const splits = [
      [[unit('s')], [unit('m', 2), unit('1')], [unit('c')], [unit('m'), unit('1')]],
      [[unit('m')], [unit('m')], [unit('m')], [unit('1', 2), unit('c')], [unit('s')]],
    ];
    for (const parts of splits) {
      expect(inTurn(4_051, lines, parts).reduce((sum, amount) => sum + amount, 0)).toBe(4_051);
    }
  });

  it('tells one variant alone in a line from the same one inside a pack', () => {
    const lines = [
      { ...item('alone', 1, 1_000), variantId: '7' },
      { ...item('packed', 1, 600), variantId: '7' },
    ];

    expect(inTurn(1_600, lines, [[unit('packed')], [unit('alone')]])).toEqual([600, 1_000]);
  });
});
