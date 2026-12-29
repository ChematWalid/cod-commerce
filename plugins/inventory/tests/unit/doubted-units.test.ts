import { describe, expect, it } from 'vitest';
import { DoubtedUnits } from '../../application/doubted-units';
import type { UnitsInDoubt } from '../../domain/ports/units-in-doubt.port';
import { CALLER, StockWorld } from '../fakes/stock-world';

const ROWS: readonly UnitsInDoubt[] = [
  { variantId: '43', codOrderId: '1', orderNumber: '1041', units: 2 },
  { variantId: '43', codOrderId: '2', orderNumber: '1042', units: 1 },
  { variantId: '43', codOrderId: '3', orderNumber: '1043', units: 4 },
  { variantId: '44', codOrderId: '3', orderNumber: '1043', units: 1 },
];

function doubtsOf(rows: readonly UnitsInDoubt[], visibleIds: readonly string[]) {
  const asked: string[] = [];
  const doubts = new DoubtedUnits({
    reads: { ofVariants: () => (asked.push('units'), Promise.resolve(rows)) },
    visibleOrders: { among: () => (asked.push('orders'), Promise.resolve(new Set(visibleIds))) },
  });
  return { doubts, asked };
}

describe('the units a carrier may have (D6145)', () => {
  it('are told per order the member may see, and together for the others, without a number', async () => {
    const { doubts } = doubtsOf(ROWS, ['1']);

    const ofVariant = await doubts.of(CALLER.scope, ['5'], ['43', '44']);

    expect(Object.fromEntries(ofVariant)).toEqual({
      '43': [
        { units: 2, orderNumber: '1041' },
        { units: 5, orderNumber: null },
      ],
      '44': [{ units: 1, orderNumber: null }],
    });
  });

  it('ask which orders are visible only when there are some', async () => {
    const { doubts, asked } = doubtsOf([], []);

    await doubts.of(CALLER.scope, ['5'], []);
    await doubts.of(CALLER.scope, ['5'], ['43']);

    expect(asked).toEqual(['units']);
  });

  it('come with what a count or an adjustment answers, to a member who sees the levels', async () => {
    const world = new StockWorld();
    const variantId = world.variant('43');
    await world.add({ variantId, quantity: 5 });
    world.unitsInDoubt.push(...ROWS.slice(0, 1));
    world.visibleOrderIds.add('1');

    const seen = await world.views.of(CALLER, [variantId], { levels: true, prices: false });
    const unseen = await world.views.of(CALLER, [variantId], { levels: false, prices: false });

    expect(seen[0]?.inDoubt).toEqual([{ units: 2, orderNumber: '1041' }]);
    expect(unseen[0]).not.toHaveProperty('inDoubt');
  });
});
