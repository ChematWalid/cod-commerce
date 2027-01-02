import { toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { GoodsSettlement } from '../../application/goods-settlement.service';
import type { GoodsMove } from '../../domain/goods-out';
import type { GoodsBack } from '../../domain/ports/return-stock.port';
import { isNothingOut } from '../../domain/settled-goods';

const AT = new Date('2026-12-28T10:00:00Z');
const sale = (change: Partial<GoodsMove> = {}): GoodsMove => ({
  ...{ variantId: '42', fulfilmentId: '31', units: 3, isCounted: true, unitCost: 900 },
  ...{ fulfilmentState: 'Shipped', soldAt: AT, shelfCounts: 0, places: [], movementId: '1', isTold: false },
  ...change,
});
const back = (change: Partial<GoodsBack> = {}): GoodsBack => ({
  ...{ returnId: '80', variantId: '42', restockedQty: 3, damagedQty: 0, missingQty: 0, missingSince: null },
  ...{ writtenOffQty: 0, shelfMoved: 3, shelfPlaces: [], damagedMoved: 0, shelfCounts: 0, damagedCounts: 0 },
  settled: [],
  ...change,
});

describe('an order of which nothing is out any more', () => {
  it.each<[string, Parameters<typeof isNothingOut>, boolean]>([
    ['came back whole', ['back', [sale()], [back()]], true],
    [
      'came back, one broken and one written off',
      ['back', [sale()], [back({ restockedQty: 1, damagedQty: 1, writtenOffQty: 1 })]],
      true,
    ],
    ['came back in two returns', ['back', [sale()], [back({ restockedQty: 1 }), back({ restockedQty: 2 })]], true],
    ['is lost', ['lost', [sale()], []], true],
    ['came back uncounted', ['back', [sale({ isCounted: false })], []], true],
    ['came back after Vendure had put it back', ['back', [sale({ fulfilmentState: 'Cancelled' })], []], true],
    ['waits for its return', ['back', [sale()], []], false],
    ['misses a unit', ['back', [sale()], [back({ restockedQty: 2, missingQty: 1 })]], false],
    ['brought one of its two products back', ['back', [sale(), sale({ variantId: '43' })], [back()]], false],
    ['is on its way', ['away', [], []], false],
    ['is delivered', ['delivered', [sale()], [back()]], false],
  ])('is one that %s', (_case, known, expected) => {
    expect(isNothingOut(...known)).toBe(expected);
  });

  it('is told to the order, and taken back when goods are out again', async () => {
    const told: unknown[] = [];
    let goods = [back()];
    const settlement = new GoodsSettlement({
      goods: { movesOf: () => Promise.resolve([sale()]) },
      back: { ofOrder: () => Promise.resolve(goods) },
      orders: { settle: (_scope, id, at) => Promise.resolve(void told.push([id, at])) },
      now: () => AT,
    });
    const scope = { businessId: toBusinessId('7') };
    const order = { codOrderId: '900', storeId: '5' };

    await settlement.settle(scope, order, 'back');
    goods = [];
    await settlement.settle(scope, order, 'back');

    expect(told).toEqual([
      ['900', AT],
      ['900', null],
    ]);
  });
});
