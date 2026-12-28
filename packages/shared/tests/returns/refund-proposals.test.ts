import { describe, expect, it } from 'vitest';
import {
  goodsShareOf,
  NOTHING_GIVEN,
  type PaidItem,
  type RefundableReturn,
  refundProposalsOf,
  type StandingCredit,
} from '../../src';

const item = (id: string, quantity: number, total: number, acceptedQuantity: number | null = null): PaidItem => ({
  ...{ id, variantId: `v${id}`, quantity, total, acceptedQuantity },
});
const day = (count: number): Date => new Date(Date.UTC(2026, 11, count));
const back = (
  id: string,
  on: number,
  unitId: string,
  { quantity = 1, refusedQuantity = 0 } = {},
): RefundableReturn => ({
  ...{ id, processedAt: day(on), arrived: [{ id: unitId, quantity, refusedQuantity }] },
});
const NO_CREDIT = { standing: [], spentElsewhere: 0 };
const sumOf = (proposals: ReadonlyMap<string, number>): number =>
  [...proposals.values()].reduce((sum, amount) => sum + amount, 0);

describe('the refunds an order proposes, worked out together (D6331)', () => {
  const LINE = [item('1', 3, 3_000, 2)];

  it.each<[string, RefundableReturn[], [string, number][]]>([
    ['a refused unit alone', [back('r', 1, '1', { quantity: 1, refusedQuantity: 1 })], [['r', 0]]],
    ['the accepted ones alone', [back('a', 1, '1', { quantity: 2 })], [['a', 2_000]]],
    [
      'a refused one first',
      [back('r', 1, '1', { quantity: 1, refusedQuantity: 1 }), back('a', 2, '1', { quantity: 2 })],
      [
        ['r', 0],
        ['a', 2_000],
      ],
    ],
    [
      'a refused one last',
      [back('a', 1, '1', { quantity: 2 }), back('r', 2, '1', { quantity: 1, refusedQuantity: 1 })],
      [
        ['a', 2_000],
        ['r', 0],
      ],
    ],
    ['all three together', [back('a', 1, '1', { quantity: 3, refusedQuantity: 1 })], [['a', 2_000]]],
    ['more refused than arrived', [back('a', 1, '1', { quantity: 1, refusedQuantity: 2 })], [['a', 0]]],
  ])('gives the two units kept of three what was paid for them: %s', (_case, returns, proposals) => {
    expect([...refundProposalsOf(2_000, LINE, returns, NO_CREDIT)]).toEqual(proposals);
  });

  it('adds up to the whole for two returns in either order', () => {
    const caps = [item('c', 3, 100)];

    const oneFirst = refundProposalsOf(
      100,
      caps,
      [back('one', 1, 'c'), back('two', 2, 'c', { quantity: 2 })],
      NO_CREDIT,
    );
    const twoFirst = refundProposalsOf(
      100,
      caps,
      [back('one', 2, 'c'), back('two', 1, 'c', { quantity: 2 })],
      NO_CREDIT,
    );

    expect(Object.fromEntries(oneFirst)).toEqual({ one: 33, two: 67 });
    expect(Object.fromEntries(twoFirst)).toEqual({ one: 34, two: 66 });
  });

  it('takes a credit spent elsewhere off, the latest return first', () => {
    const goods = [item('1', 3, 3_000)];
    const all = [back('all', 1, '1', { quantity: 3 })];
    const parts = [back('first', 1, '1', { quantity: 2 }), back('last', 2, '1')];

    const whole = refundProposalsOf(3_000, goods, all, { standing: [], spentElsewhere: 2_500 });
    const split = refundProposalsOf(3_000, goods, parts, { standing: [], spentElsewhere: 2_500 });

    expect([...whole]).toEqual([['all', 500]]);
    expect(Object.fromEntries(split)).toEqual({ first: 500, last: 0 });
  });

  it('counts a standing credit where it stands in time, also once an earlier return was reversed', () => {
    const caps = [item('c', 3, 100)];
    const credit = { at: day(2), units: [{ id: 'c', quantity: 1 }], amount: 33 };
    const credits = { standing: [credit], spentElsewhere: 0 };

    const kept = refundProposalsOf(100, caps, [back('first', 1, 'c'), back('third', 3, 'c')], credits);
    const reversed = refundProposalsOf(100, caps, [back('third', 3, 'c'), back('again', 4, 'c')], credits);

    expect(Object.fromEntries(kept)).toEqual({ first: 33, third: 34 });
    expect(Object.fromEntries(reversed)).toEqual({ third: 33, again: 34 });
  });

  it('refunds the cap of a pack whose shirt was exchanged', () => {
    const pack = [item('shirt', 1, 1_600), item('cap', 1, 800)];
    const credit = { at: day(1), units: [{ id: 'shirt', quantity: 1 }], amount: 1_600 };

    const proposals = refundProposalsOf(2_400, pack, [back('cap', 2, 'cap')], {
      ...{ standing: [credit], spentElsewhere: 0 },
    });

    expect([...proposals]).toEqual([['cap', 800]]);
  });

  it('never adds to more than was paid when a frozen credit is above its share', () => {
    const goods = [item('1', 2, 2_000)];
    const credit = { at: day(2), units: [{ id: '1', quantity: 1 }], amount: 1_500 };

    const proposals = refundProposalsOf(2_000, goods, [back('a', 1, '1')], { standing: [credit], spentElsewhere: 0 });

    expect([...proposals]).toEqual([['a', 500]]);
  });
});

/** Numbers that look random and are the same on every run. */
function sequenceOf(seed: number): (below: number) => number {
  let state = seed;
  return (below) => {
    state = (state * 48_271) % 2_147_483_647;
    return state % below;
  };
}

/** An order of plain lines and pack products, its accepted units dealt over a few returns and perhaps one credit. */
function aSplit(next: (below: number) => number) {
  const items = Array.from({ length: 1 + next(4) }, (_line, index) => {
    const quantity = 1 + next(5);
    return item(String(index), quantity, next(4_000), next(3) === 0 ? next(quantity + 1) : null);
  });
  const goodsPaid = next(9_000);
  const units = items.flatMap(({ id, quantity, acceptedQuantity }) =>
    Array.from({ length: quantity }, (_unit, index) => ({ id, isRefused: index >= (acceptedQuantity ?? quantity) })),
  );
  const parts = Array.from({ length: 1 + next(4) }, (): typeof units => []);
  for (const unit of units) parts[next(parts.length)]?.push(unit);
  const days = parts.map((_part, index) => ({ index, key: next(1_000) })).sort((left, right) => left.key - right.key);
  return { items, goodsPaid, parts: days.map(({ index }) => parts[index] ?? []), hasCredit: next(2) === 0 };
}

describe('any split of an order', () => {
  it('gives exactly what was paid once every accepted unit is back, and never more on the way', () => {
    const next = sequenceOf(668);
    for (let round = 0; round < 2_000; round += 1) {
      const { items, goodsPaid, parts, hasCredit } = aSplit(next);
      const returns: RefundableReturn[] = parts.map((part, index) => ({
        ...{ id: String(index), processedAt: day(index + 1) },
        arrived: part.map(({ id, isRefused }) => ({ id, quantity: 1, refusedQuantity: isRefused ? 1 : 0 })),
      }));
      const standing: StandingCredit[] = [];
      const [exchanged] = hasCredit ? returns.splice(next(returns.length), 1) : [];
      if (exchanged !== undefined) {
        const units = exchanged.arrived.filter(({ refusedQuantity }) => refusedQuantity === 0);
        const earlier = returns
          .filter(({ processedAt }) => processedAt < exchanged.processedAt)
          .flatMap(({ arrived }) => arrived.filter(({ refusedQuantity }) => refusedQuantity === 0));
        const before = { units: earlier, amount: goodsShareOf(goodsPaid, items, earlier, NOTHING_GIVEN) };
        standing.push({ at: exchanged.processedAt, units, amount: goodsShareOf(goodsPaid, items, units, before) });
      }
      const credits = { standing, spentElsewhere: 0 };
      const credited = standing.reduce((sum, { amount }) => sum + amount, 0);
      const isWorthless = items.every(
        ({ total, quantity, acceptedQuantity }) =>
          Math.floor((total * (acceptedQuantity ?? quantity)) / quantity) === 0,
      );

      const all = sumOf(refundProposalsOf(goodsPaid, items, returns, credits));
      const some = sumOf(refundProposalsOf(goodsPaid, items, returns.slice(1), credits));

      expect(all + credited).toBe(isWorthless ? 0 : goodsPaid);
      expect(some + credited).toBeLessThanOrEqual(goodsPaid);
    }
  });
});
