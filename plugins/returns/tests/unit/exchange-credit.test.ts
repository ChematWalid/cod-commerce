import type { ReturnLine } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { ExchangeCredit } from '../../application/exchange-credit';
import type { ReturnedOrder } from '../../domain/ports/returned-orders.port';
import { anOrder, aReturn, NOW, TX } from './corrected-returns-world';

const line = (id: string, quantity: number, total: number, acceptedQuantity: number | null = null) => ({
  ...{ id, productId: '3', variantId: `v${id}`, quantity, label: null, total, acceptedQuantity },
});
const units = (itemId: string, quantity: number, refusedQuantity = 0) => ({
  ...{ itemId, productId: '3', variantId: `v${itemId}`, quantity, refusedQuantity },
});
const wentTo = (variantId: string, restockQty: number, missingQty = 0): ReturnLine => ({
  ...{ productId: '3', variantId, restockQty, damagedQty: 0, missingQty },
});
const DELIVERED = { status: 'Delivered', deliveredAt: NOW } as const;

const creditOver = ({
  orders = [],
  lines = {},
}: { orders?: readonly ReturnedOrder[]; lines?: Readonly<Record<string, ReturnLine[]>> } = {}) =>
  new ExchangeCredit(
    { find: (_scope, _stores, id) => Promise.resolve(orders.find((order) => order.id === id) ?? null) },
    { linesOf: (_scope, id) => Promise.resolve(lines[id] ?? []) },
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

  it.each([
    ['open', 'after-delivery'],
    ['reversed', 'after-delivery'],
    ['processed', 'undelivered'],
  ] as const)('counts nothing as given before for an earlier return %s, %s', async (state, kind) => {
    const order = anOrder('5', { ...DELIVERED, total: 600, shippingPrice: 500, items: [line('1', 3, 100)] });
    const earlier = aReturn(kind, state, { items: [units('1', 1)] });

    expect(await creditOver({ lines: { '1': [wentTo('v1', 1)] } }).of(TX, order, [earlier], [units('1', 1)])).toBe(33);
  });

  it('refuses to guess when a processed return has no date', async () => {
    const order = anOrder('5', { ...DELIVERED, total: 2_500, shippingPrice: 500, items: TWO });
    const undated = aReturn('after-delivery', 'processed', { items: [units('1', 1)], processedAt: null });

    await expect(creditOver().of(TX, order, [undated], [units('2', 1)])).rejects.toThrow('has no date');
  });

  describe('after an earlier exchange whose old goods were kept (D6331)', () => {
    const earlier = (credit: number) => [
      anOrder('6', { status: 'Delivered', returnedAt: NOW, exchangeOfOrderId: '5', exchangeCredit: credit }),
    ];

    it('gives the units left all that its credit left', async () => {
      const order = anOrder('5', { ...DELIVERED, total: 600, shippingPrice: 500, items: [line('1', 3, 100)] });
      const kept = aReturn('exchange', 'processed', { items: [units('1', 1)] });
      const lines = { '1': [wentTo('v1', 0, 1)] };

      expect(await creditOver({ orders: earlier(33), lines }).of(TX, order, [kept], [units('1', 2)])).toBe(67);
    });

    it('gives nothing once its credit is all that was paid', async () => {
      const order = anOrder('5', { ...DELIVERED, total: 2_000, acceptedTotal: 1_000, shippingPrice: 0, items: TWO });
      const kept = aReturn('exchange', 'processed', { items: [units('1', 1)] });

      expect(await creditOver({ orders: earlier(1_000) }).of(TX, order, [kept], [units('2', 1)])).toBe(0);
    });

    it('counts nothing of one whose goods never came', async () => {
      const order = anOrder('5', { ...DELIVERED, total: 600, shippingPrice: 500, items: [line('1', 3, 100)] });
      const failed = aReturn('exchange', 'void', { items: [units('1', 1)] });

      expect(await creditOver({ orders: earlier(33) }).of(TX, order, [failed], [units('1', 1)])).toBe(33);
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
