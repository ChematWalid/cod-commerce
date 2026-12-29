import { describe, expect, it } from 'vitest';
import { ExchangeCredit } from '../../application/exchange-credit';
import type { ReturnedOrder } from '../../domain/ports/returned-orders.port';
import type { ArrivedLine } from '../../domain/units';
import { anOrder, aReturn, NOW, TX } from './corrected-returns-world';

const line = (id: string, quantity: number, total: number, acceptedQuantity: number | null = null) => ({
  ...{ id, itemId: id, componentId: null, productId: '3', variantId: `v${id}`, quantity },
  ...{ label: null, pack: null, total, acceptedQuantity },
});
const packed = (id: string, quantity: number, total: number, variantId = `v${id}`) => ({
  ...{ ...line(id, quantity, total), itemId: '9', componentId: id, variantId },
  pack: { variantId: 'v9', label: null, packs: 1, contents: [] },
});
const units = (itemId: string, quantity: number, refusedQuantity = 0) => ({
  ...{ itemId, componentId: null, productId: '3', variantId: `v${itemId}`, quantity, refusedQuantity },
});
const packedUnits = (componentId: string, quantity: number, variantId = `v${componentId}`) => ({
  ...{ ...units('9', quantity), componentId, variantId },
});
const wentTo = (variantId: string, restockQty: number, missingQty = 0, isPaidFirst = false): ArrivedLine => ({
  ...{ productId: '3', variantId, restockQty, damagedQty: 0, missingQty, isPaidFirst },
});
const DELIVERED = { status: 'Delivered', deliveredAt: NOW } as const;

const creditOver = ({
  orders = [],
  lines = {},
  found = [],
}: {
  orders?: readonly ReturnedOrder[];
  lines?: Readonly<Record<string, ArrivedLine[]>>;
  found?: readonly (readonly [string, number])[];
} = {}) =>
  new ExchangeCredit(
    { find: (_scope, _stores, id) => Promise.resolve(orders.find((order) => order.id === id) ?? null) },
    { linesOf: (_scope, id) => Promise.resolve(lines[id] ?? []) },
    { foundOf: () => Promise.resolve(new Map(found)) },
  );

describe('the credit of an exchange (D5307, D6331)', () => {
  const TWO = [line('1', 1, 1_000), line('2', 1, 1_000)];

  it('is what the buyer paid for the goods given back, never the delivery', async () => {
    const order = anOrder('5', { ...DELIVERED, total: 2_500, shippingPrice: 500, items: TWO });

    expect(await creditOver().of(TX, order, [], [units('1', 1)])).toBe(1_000);
    expect(await creditOver().of(TX, order, [], [units('1', 1), units('2', 1)])).toBe(2_000);
  });

  it('adds up with an earlier refund to exactly what a short payment paid for the goods', async () => {
    const paid = { ...DELIVERED, total: 2_500, acceptedTotal: 1_700, shippingPrice: 500 };
    const refunded = aReturn('after-delivery', 'processed', { items: [units('1', 1)] });

    const credit = creditOver({ lines: { '1': [wentTo('v1', 1)] } });

    expect(await credit.of(TX, anOrder('5', { ...paid, items: TWO }), [refunded], [units('2', 1)])).toBe(850);
  });

  it('of kept units is their share of the cash paid, all of it for all of them (D6610)', async () => {
    const paid = { ...DELIVERED, total: 3_500, acceptedTotal: 2_500, shippingPrice: 500 };
    const order = anOrder('5', { ...paid, items: [line('1', 3, 3_000, 2)] });
    const refused = aReturn('refused', 'processed', { items: [units('1', 1, 1)] });

    const credit = creditOver({ lines: { '1': [wentTo('v1', 1)] } });

    expect(await credit.of(TX, order, [refused], [units('1', 1)])).toBe(1_000);
    expect(await credit.of(TX, order, [refused], [units('1', 2)])).toBe(2_000);
  });

  it('gives the dinar that rounding kept back to the last unit', async () => {
    const order = anOrder('5', { ...DELIVERED, total: 600, shippingPrice: 500, items: [line('1', 3, 100)] });
    const refunded = aReturn('after-delivery', 'processed', { items: [units('1', 1)] });
    const lines = { '1': [wentTo('v1', 1)] };

    expect(await creditOver({ lines }).of(TX, order, [refunded], [units('1', 2)])).toBe(67);
  });

  it.each([
    ['missing', units('1', 1), [wentTo('v1', 0, 1)]],
    ['refused', units('1', 1, 1), [wentTo('v1', 1)]],
  ])('counts nothing as given before for a unit that was %s', async (_case, expected, went) => {
    const order = anOrder('5', { ...DELIVERED, total: 600, shippingPrice: 500, items: [line('1', 3, 100)] });
    const earlier = aReturn('after-delivery', 'processed', { items: [expected] });

    expect(await creditOver({ lines: { '1': went } }).of(TX, order, [earlier], [units('1', 1)])).toBe(33);
  });

  it('counts a missing unit found since as given before, so the last unit takes the rest', async () => {
    const order = anOrder('5', { ...DELIVERED, total: 600, shippingPrice: 500, items: [line('1', 3, 100)] });
    const earlier = aReturn('after-delivery', 'processed', { items: [units('1', 2)] });
    const credit = creditOver({ lines: { '1': [wentTo('v1', 1, 1)] }, found: [['v1', 1]] });

    expect(await credit.of(TX, order, [earlier], [units('1', 1)])).toBe(34);
  });

  it.each([
    ['open', 'after-delivery'],
    ['reversed', 'after-delivery'],
    ['processed', 'undelivered'],
  ] as const)('counts nothing as given before for an earlier return %s, %s', async (state, kind) => {
    const order = anOrder('5', { ...DELIVERED, total: 600, shippingPrice: 500, items: [line('1', 3, 100)] });
    const earlier = aReturn(kind, state, { items: [units('1', 1)] });

    expect(await creditOver({ lines: { '1': [wentTo('v1', 1)] } }).of(TX, order, [earlier], [units('1', 1)])).toBe(33);
  });

  it.each([
    [false, 66],
    [true, 67],
  ])(
    'counts the unit that arrived as given back when staff say it is the paid one: %s',
    async (isPaidFirst, credit) => {
      const order = anOrder('5', { ...DELIVERED, total: 600, shippingPrice: 500, items: [line('1', 3, 100)] });
      const earlier = aReturn('after-delivery', 'processed', { items: [units('1', 2, 1)] });
      const lines = { '1': [wentTo('v1', 1, 1, isPaidFirst)] };

      expect(await creditOver({ lines }).of(TX, order, [earlier], [units('1', 2)])).toBe(credit);
    },
  );

  it('refuses to guess when a processed return has no date', async () => {
    const order = anOrder('5', { ...DELIVERED, total: 2_500, shippingPrice: 500, items: TWO });
    const undated = aReturn('after-delivery', 'processed', { items: [units('1', 1)], processedAt: null });

    await expect(creditOver().of(TX, order, [undated], [units('2', 1)])).rejects.toThrow('has no date');
  });

  describe('after an earlier exchange whose old goods were kept (D6331)', () => {
    const earlier = (credit: number) => [
      anOrder('6', { ...DELIVERED, returnedAt: NOW, exchangeOfOrderId: '5', exchangeCredit: credit }),
    ];

    it('gives the units left all that its credit left', async () => {
      const order = anOrder('5', { ...DELIVERED, total: 600, shippingPrice: 500, items: [line('1', 3, 100)] });
      const kept = aReturn('exchange', 'processed', { items: [units('1', 1)] });
      const lines = { '1': [wentTo('v1', 0, 1)] };

      expect(await creditOver({ orders: earlier(33), lines }).of(TX, order, [kept], [units('1', 2)])).toBe(67);
    });

    it('counts from the day it was placed, not from the day its old goods arrived', async () => {
      const LATER = new Date('2026-12-30T12:00:00Z');
      const order = anOrder('5', { ...DELIVERED, total: 603, shippingPrice: 500, items: [line('1', 4, 103)] });
      const placed = [
        { ...anOrder('6', { ...DELIVERED, exchangeOfOrderId: '5', exchangeCredit: 25 }), createdAt: NOW },
      ];
      const kept = aReturn('exchange', 'processed', { items: [units('1', 1)], processedAt: LATER });
      const between = new Date('2026-12-29T12:00:00Z');
      const refunded = aReturn('after-delivery', 'processed', {
        ...{ id: '2', items: [units('1', 2)], processedAt: between },
      });
      const credit = creditOver({ orders: placed, lines: { '2': [wentTo('v1', 2)] } });

      expect(await credit.of(TX, order, [kept, refunded], [units('1', 1)])).toBe(26);
    });

    it('gives nothing once its credit is all that was paid', async () => {
      const order = anOrder('5', { ...DELIVERED, total: 2_000, acceptedTotal: 1_000, shippingPrice: 0, items: TWO });
      const kept = aReturn('exchange', 'processed', { items: [units('1', 1)] });

      expect(await creditOver({ orders: earlier(1_000) }).of(TX, order, [kept], [units('2', 1)])).toBe(0);
    });

    it('counts the goods of one that failed as given back, not as its credit (ruling 34)', async () => {
      const paid = { ...DELIVERED, total: 2_500, acceptedTotal: 1_700, shippingPrice: 500, items: TWO };
      const back = aReturn('exchange', 'processed', { items: [units('1', 1)] });
      const failed = anOrder('6', {
        status: 'Returned',
        returnedAt: NOW,
        exchangeOfOrderId: '5',
        exchangeCredit: 1_000,
      });
      const credit = creditOver({ orders: [failed], lines: { '1': [wentTo('v1', 1)] } });

      expect(await credit.of(TX, anOrder('5', paid), [back], [units('2', 1)])).toBe(850);
    });

    it('counts nothing of one whose goods never came', async () => {
      const order = anOrder('5', { ...DELIVERED, total: 600, shippingPrice: 500, items: [line('1', 3, 100)] });
      const failed = aReturn('exchange', 'void', { items: [units('1', 1)] });

      expect(await creditOver({ orders: earlier(33) }).of(TX, order, [failed], [units('1', 1)])).toBe(33);
    });
  });

  describe('of an order with an earlier exchange found after it failed (D6331)', () => {
    const PAIR = [line('1', 1, 2_000), line('2', 1, 1_000)];
    const order = anOrder('5', { ...DELIVERED, total: 3_500, shippingPrice: 500, items: PAIR });
    const found = anOrder('6', { ...DELIVERED, total: 1_500, exchangeCredit: 2_000, exchangeOfOrderId: '5' });
    const second = anOrder('7', { ...DELIVERED, total: 1_500, exchangeCredit: 2_000, exchangeOfOrderId: '5' });
    const failed = aReturn('exchange', 'void', { items: [units('1', 1)] });
    const took = aReturn('exchange', 'processed', { id: '2', exchangeOrderId: '7', items: [units('1', 1)] });

    it('gives nothing for the rest when both exchanges of the same goods were delivered', async () => {
      expect(await creditOver({ orders: [found, second] }).of(TX, order, [failed, took], [units('2', 1)])).toBe(0);
    });

    it('gives what the rest is worth when the first one stayed lost', async () => {
      const lost = { ...found, status: 'Returned', deliveredAt: null, lostAt: NOW } as const;

      expect(await creditOver({ orders: [lost, second] }).of(TX, order, [failed, took], [units('2', 1)])).toBe(1_000);
    });
  });

  describe('of the products of a pack (D6344)', () => {
    const PACK = [packed('91', 1, 1_600), packed('92', 1, 800)];
    const order = anOrder('5', { ...DELIVERED, total: 2_900, shippingPrice: 500, items: PACK });

    it('is the share of the one that comes back', async () => {
      expect(await creditOver().of(TX, order, [], [packedUnits('91', 1)])).toBe(1_600);
      expect(await creditOver().of(TX, order, [], [packedUnits('92', 1)])).toBe(800);
    });

    it('leaves out what an earlier return of the same pack refunded', async () => {
      const three = anOrder('5', {
        ...{ ...DELIVERED, total: 2_200, shippingPrice: 500 },
        items: [packed('91', 1, 1_600), packed('92', 3, 100)],
      });
      const refunded = aReturn('after-delivery', 'processed', { items: [packedUnits('92', 1)] });
      const lines = { '1': [wentTo('v92', 1)] };

      expect(await creditOver({ lines }).of(TX, three, [refunded], [packedUnits('92', 2)])).toBe(67);
      expect(await creditOver({ lines }).of(TX, three, [refunded], [packedUnits('91', 1)])).toBe(1_600);
    });

    it('tells the same shirt alone from the one in the pack', async () => {
      const alone = { ...line('8', 1, 2_000), variantId: 'v91' };
      const both = anOrder('5', { ...DELIVERED, total: 4_900, shippingPrice: 500, items: [...PACK, alone] });

      expect(await creditOver().of(TX, both, [], [packedUnits('91', 1)])).toBe(1_600);
      expect(await creditOver().of(TX, both, [], [units('8', 1)])).toBe(2_000);
    });
  });

  describe('of goods that were an exchange themselves (D5318)', () => {
    const original = anOrder('4', DELIVERED);
    const exchange = (facts: Partial<ReturnedOrder> = {}) =>
      anOrder('5', {
        ...{ ...DELIVERED, total: 2_500, shippingPrice: 500, exchangeCredit: 3_000, exchangeOfOrderId: '4' },
        ...{ items: TWO, ...facts },
      });
    const all = [units('1', 1), units('2', 1)];

    it('counts what their own credit paid', async () => {
      expect(await creditOver({ orders: [original] }).of(TX, exchange(), [], all)).toBe(2_000);
    });

    it('counts only their cash when the original never reached the buyer', async () => {
      const never = { ...original, status: 'Shipped', deliveredAt: null } as const;

      expect(await creditOver({ orders: [never] }).of(TX, exchange(), [], all)).toBe(0);
    });

    it('asks the whole chain', async () => {
      const middle = { ...original, exchangeOfOrderId: '3', exchangeCredit: 100 };
      const first = anOrder('3', { status: 'Returned', returnedAt: NOW });

      expect(await creditOver({ orders: [middle, first] }).of(TX, exchange(), [], all)).toBe(0);
    });
  });
});
