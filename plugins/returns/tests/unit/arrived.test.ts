import { type ArrivedUnits, paidUnitsOf } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { arrivedUnitsOf, canChooseFirst, paidFirstOf, shortOf, withFound } from '../../domain/arrived';

const line = (id: string, variantId: string, quantity: number, total: number) => ({
  ...{ id, variantId, quantity, total, acceptedQuantity: null },
});
const units = (itemId: string, variantId: string, quantity: number, refusedQuantity = 0) => ({
  ...{ itemId, componentId: null, variantId, quantity, refusedQuantity, productId: null },
});
const went = (variantId: string, restockQty: number, facts: { damagedQty?: number; isPaidFirst?: boolean } = {}) => ({
  ...{ variantId, restockQty, damagedQty: 0, isPaidFirst: false, ...facts },
});
const packedUnits = (componentId: string, variantId: string, quantity: number) => ({
  ...{ ...units('5', variantId, quantity), componentId },
});

describe('the units of a return that arrived, by order line (D6323)', () => {
  it('counts the shelved and the damaged, never the missing', () => {
    const lines = [{ ...went('7', 1, { damagedQty: 1 }), missingQty: 1 }];

    expect(arrivedUnitsOf([line('1', '7', 3, 3_000)], [units('1', '7', 3, 1)], lines)).toEqual([
      { id: '1', quantity: 2, refusedQuantity: 1 },
    ]);
  });

  it('takes the dearer line first when a variant is on two, then the older one', () => {
    const ordered = [line('9', '7', 1, 0), line('10', '7', 2, 1_000), line('11', '7', 2, 1_000)];
    const expected = [units('9', '7', 1), units('10', '7', 2), units('11', '7', 2)];

    const arrived = arrivedUnitsOf(ordered, expected, [went('7', 3)]);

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

    const back = arrivedUnitsOf(ordered, expected, [went('7', 1, { damagedQty: 1 })]);

    const byId = new Map(back.map(({ id, quantity }) => [id, quantity]));
    expect({ alone: byId.get('8'), packed: byId.get('91') }).toEqual(arrived);
  });

  it.each([
    ['only one arrived', 1, 0],
    ['both arrived', 2, 1],
  ])('counts a refused unit before a paid one of the same product, %s (D6622)', (_case, restockQty, paid) => {
    const ordered = [line('1', '7', 1, 3_000), line('2', '7', 1, 1_000)];
    const lines = [went('7', restockQty)];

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

    const arrived = arrivedUnitsOf(ordered, expected, [went('7', 2)]);

    expect(arrived.map(({ id, quantity }) => [id, quantity])).toEqual([
      ['3', 1],
      ['2', 0],
      ['1', 1],
    ]);
  });

  it('gives a unit found later to the dearer of two lines still waiting for one', () => {
    const ordered = [line('91', '7', 1, 1_000), line('8', '7', 1, 2_000)];
    const expected = [packedUnits('91', '7', 1), units('8', '7', 1)];
    const lines = [
      withFound({ variantId: '7', restockQty: 0, damagedQty: 0, isPaidFirst: false }, new Map([['7', 1]])),
    ];

    expect(arrivedUnitsOf(ordered, expected, lines).map(({ id, quantity }) => [id, quantity])).toEqual([
      ['8', 1],
      ['91', 0],
    ]);
  });

  it('keeps what staff said about the unit that arrived when another turns up later', () => {
    const ordered = [line('1', '7', 3, 3_000)];
    const expected = [{ ...units('1', '7', 3), refusedQuantity: 1 }];
    const said = { variantId: '7', restockQty: 1, damagedQty: 0, isPaidFirst: true };

    expect(arrivedUnitsOf(ordered, expected, [withFound(said, new Map([['7', 1]]))])).toEqual([
      { id: '1', quantity: 2, refusedQuantity: 0 },
    ]);
  });

  it('leaves out the lines the return does not name', () => {
    const ordered = [line('1', '7', 1, 500), line('2', '8', 1, 500)];

    expect(arrivedUnitsOf(ordered, [units('2', '8', 1)], [went('8', 1)])).toEqual([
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

    const short = shortOf(expected, went('7', arrived));

    expect(short === undefined ? null : [short.countedAsRefused, short.paidAwaited]).toEqual(told);
  });
});

describe('a return whose arrived unit staff say is the paid one (issue 838)', () => {
  const paidIn = (arrived: readonly ArrivedUnits[]): number =>
    paidUnitsOf(arrived).reduce((sum, { quantity }) => sum + quantity, 0);
  const ORDERED = [line('1', '7', 1, 1_000), line('2', '7', 1, 3_000), line('3', '8', 1, 500)];
  const EXPECTED = [units('1', '7', 1, 1), units('2', '7', 1), units('3', '8', 1, 1)];

  it.each([
    [false, { quantity: 0, refusedQuantity: 0 }, { quantity: 1, refusedQuantity: 1 }],
    [true, { quantity: 1, refusedQuantity: 0 }, { quantity: 0, refusedQuantity: 0 }],
  ])('counts one of a refused and a paid one as the paid one only then: %s', (isPaidFirst, paid, refused) => {
    const arrived = arrivedUnitsOf(ORDERED, EXPECTED, [went('7', 1, { isPaidFirst }), went('8', 1)]);

    expect(arrived.find(({ id }) => id === '2')).toEqual({ id: '2', ...paid });
    expect(arrived.find(({ id }) => id === '1')).toEqual({ id: '1', ...refused });
    expect(arrived.find(({ id }) => id === '3')).toEqual({ id: '3', quantity: 1, refusedQuantity: 1 });
    expect(paidIn(arrived)).toBe(isPaidFirst ? 1 : 0);
  });

  it('counts the paid units of a line that holds both kinds', () => {
    const count = (isPaidFirst: boolean) =>
      arrivedUnitsOf([line('1', '7', 3, 3_000)], [units('1', '7', 3, 1)], [went('7', 1, { isPaidFirst })]);

    expect(count(false)).toEqual([{ id: '1', quantity: 1, refusedQuantity: 1 }]);
    expect(count(true)).toEqual([{ id: '1', quantity: 1, refusedQuantity: 0 }]);
    expect([paidIn(count(false)), paidIn(count(true))]).toEqual([0, 1]);
  });

  it('is no longer short, and can be taken back', () => {
    expect(shortOf(EXPECTED, went('7', 1, { isPaidFirst: true }))).toBeUndefined();
    expect(canChooseFirst(EXPECTED, went('7', 1, { isPaidFirst: true }))).toBe(true);
    expect(canChooseFirst(EXPECTED, went('7', 1))).toBe(true);
    expect(canChooseFirst(EXPECTED, went('7', 2))).toBe(false);
    expect(canChooseFirst(EXPECTED, went('8', 1))).toBe(false);
  });

  it.each([
    ['two refused and one paid, two arrived', [2, 1, 2], [1, 0, 1, 1]],
    ['one refused and two paid, one arrived', [1, 2, 1], [1, 1, 0, 1]],
  ] as const)('says what arrived and what is awaited of each kind: %s', (_case, [refused, paid, arrived], counts) => {
    const expected = [units('1', '7', refused, refused), units('2', '7', paid)];
    const [paidArrived, paidAwaited, refusedArrived, refusedAwaited] = counts;

    expect(paidFirstOf(expected, went('7', arrived, { isPaidFirst: true }))).toEqual({
      ...{ paidArrived, paidAwaited, refusedArrived, refusedAwaited },
    });
    expect(paidFirstOf(expected, went('7', arrived))).toBeUndefined();
    expect(paidFirstOf(expected, went('7', refused + paid, { isPaidFirst: true }))).toBeUndefined();
  });

  it('changes which units arrived, never how many, and nothing once all did', () => {
    let seed = 838;
    const upTo = (max: number): number => {
      seed = (seed * 48_271) % 2_147_483_647;
      return seed % (max + 1);
    };
    for (let round = 0; round < 500; round += 1) {
      const lines = Array.from({ length: 1 + upTo(4) }, (_, at) => {
        const quantity = 1 + upTo(3);
        const variantId = String(7 + upTo(1));
        const id = String(at + 1);
        return {
          ordered: line(id, variantId, quantity, upTo(5) * 700),
          expected:
            at % 2 === 0 ? units(id, variantId, quantity, upTo(quantity)) : packedUnits(id, variantId, quantity),
        };
      });
      const ordered = lines.map((each) => each.ordered);
      const expected = lines.map((each) => each.expected);
      const awaited = (variantId: string) =>
        expected.reduce((sum, back) => sum + (back.variantId === variantId ? back.quantity : 0), 0);
      const refused = (variantId: string) =>
        expected.reduce((sum, back) => sum + (back.variantId === variantId ? back.refusedQuantity : 0), 0);
      const [seven, eight] = [upTo(awaited('7')), upTo(awaited('8'))];
      const count = (isPaidFirst: boolean, sevens = seven, eights = eight) =>
        arrivedUnitsOf(ordered, expected, [went('7', sevens, { isPaidFirst }), went('8', eights, { isPaidFirst })]);
      const total = (arrived: readonly ArrivedUnits[]) => arrived.reduce((sum, { quantity }) => sum + quantity, 0);
      const paidOf = (variantId: string) => awaited(variantId) - refused(variantId);

      expect([total(count(false)), total(count(true))]).toEqual([seven + eight, seven + eight]);
      expect(paidIn(count(true))).toBe(Math.min(seven, paidOf('7')) + Math.min(eight, paidOf('8')));
      expect(paidIn(count(false))).toBe(Math.max(0, seven - refused('7')) + Math.max(0, eight - refused('8')));
      expect(count(true, awaited('7'), awaited('8'))).toEqual(count(false, awaited('7'), awaited('8')));
    }
  });
});
