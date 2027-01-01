import { describe, expect, it } from 'vitest';
import { arrivedUnitsOf, shortOf, withFound } from '../../domain/arrived';

const line = (id: string, variantId: string, quantity: number, total: number) => ({
  ...{ id, variantId, quantity, total, acceptedQuantity: null },
});
const units = (itemId: string, variantId: string, quantity: number, refusedQuantity = 0) => ({
  ...{ itemId, componentId: null, variantId, quantity, refusedQuantity, productId: null },
});
const packedUnits = (componentId: string, variantId: string, quantity: number) => ({
  ...{ ...units('5', variantId, quantity), componentId },
});

describe('the units of a return that arrived, by order line (D6323)', () => {
  it('counts the shelved and the damaged, never the missing', () => {
    const lines = [{ variantId: '7', restockQty: 1, damagedQty: 1, missingQty: 1 }];

    expect(arrivedUnitsOf([line('1', '7', 3, 3_000)], [units('1', '7', 3, 1)], lines)).toEqual([
      { id: '1', quantity: 2, refusedQuantity: 1 },
    ]);
  });

  it('takes the dearer line first when a variant is on two, then the older one', () => {
    const ordered = [line('9', '7', 1, 0), line('10', '7', 2, 1_000), line('11', '7', 2, 1_000)];
    const expected = [units('9', '7', 1), units('10', '7', 2), units('11', '7', 2)];

    const arrived = arrivedUnitsOf(ordered, expected, [{ variantId: '7', restockQty: 3, damagedQty: 0 }]);

    expect(arrived.map(({ id, quantity }) => [id, quantity])).toEqual([
      ['10', 2],
      ['11', 1],
      ['9', 0],
    ]);
  });

  it.each([
    ['alone', 2_000, 3_000, { alone: 1, packed: 1 }],
    ['in the pack', 1_000, 3_000, { alone: 0, packed: 2 }],
  ])('takes the dearer unit of one shirt first, %s, by what one unit cost', (_case, alone, packed, arrived) => {
    const ordered = [line('91', '7', 2, packed), line('8', '7', 1, alone)];
    const expected = [packedUnits('91', '7', 2), units('8', '7', 1)];

    const went = arrivedUnitsOf(ordered, expected, [{ variantId: '7', restockQty: 1, damagedQty: 1 }]);

    const byId = new Map(went.map(({ id, quantity }) => [id, quantity]));
    expect({ alone: byId.get('8'), packed: byId.get('91') }).toEqual(arrived);
  });

  it.each([
    ['only one arrived', 1, 0],
    ['both arrived', 2, 1],
  ])('counts a refused unit before a paid one of the same product, %s (D6622)', (_case, restockQty, paid) => {
    const ordered = [line('1', '7', 1, 3_000), line('2', '7', 1, 1_000)];
    const lines = [{ variantId: '7', restockQty, damagedQty: 0 }];

    for (const [refusedId, paidId] of [
      ['1', '2'],
      ['2', '1'],
    ] as const) {
      const expected = [units(paidId, '7', 1), units(refusedId, '7', 1, 1)];
      const byId = new Map(arrivedUnitsOf(ordered, expected, lines).map(({ id, quantity }) => [id, quantity]));
      expect([byId.get(refusedId), byId.get(paidId)]).toEqual([1, paid]);
    }
  });

  it('then takes the dearer of the paid units', () => {
    const ordered = [line('1', '7', 1, 500), line('2', '7', 1, 1_000), line('3', '7', 1, 2_000)];
    const expected = [units('1', '7', 1, 1), units('2', '7', 1), units('3', '7', 1)];

    const arrived = arrivedUnitsOf(ordered, expected, [{ variantId: '7', restockQty: 2, damagedQty: 0 }]);

    expect(arrived.map(({ id, quantity }) => [id, quantity])).toEqual([
      ['3', 1],
      ['2', 0],
      ['1', 1],
    ]);
  });

  it('gives a unit found later to the dearer of two lines still waiting for one', () => {
    const ordered = [line('91', '7', 1, 1_000), line('8', '7', 1, 2_000)];
    const expected = [packedUnits('91', '7', 1), units('8', '7', 1)];
    const lines = [withFound({ variantId: '7', restockQty: 0, damagedQty: 0 }, new Map([['7', 1]]))];

    expect(arrivedUnitsOf(ordered, expected, lines).map(({ id, quantity }) => [id, quantity])).toEqual([
      ['8', 1],
      ['91', 0],
    ]);
  });

  it('leaves out the lines the return does not name', () => {
    const ordered = [line('1', '7', 1, 500), line('2', '8', 1, 500)];

    expect(arrivedUnitsOf(ordered, [units('2', '8', 1)], [{ variantId: '8', restockQty: 1, damagedQty: 0 }])).toEqual([
      { id: '2', quantity: 1, refusedQuantity: 0 },
    ]);
  });
});

describe('a return where a paid unit is awaited and another counted as refused (D6622)', () => {
  it.each([
    ['one of a refused and a paid one arrived', { refused: 1, paid: 1, arrived: 1 }, [1, 1]],
    ['both arrived', { refused: 1, paid: 1, arrived: 2 }, null],
    ['nothing arrived', { refused: 1, paid: 1, arrived: 0 }, null],
    ['no unit was refused', { refused: 0, paid: 2, arrived: 1 }, null],
    ['two of one refused and two paid ones arrived', { refused: 1, paid: 2, arrived: 2 }, [1, 1]],
  ])('says so, or nothing, when %s', (_case, { refused, paid, arrived }, told) => {
    const expected = [units('1', '7', refused, refused), units('2', '7', paid), units('3', '8', 5)];

    const short = shortOf(expected, { variantId: '7', restockQty: arrived, damagedQty: 0 });

    expect(short === undefined ? null : [short.countedAsRefused, short.paidAwaited]).toEqual(told);
  });
});
