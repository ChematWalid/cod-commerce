import { describe, expect, it } from 'vitest';
import {
  canTake,
  chosenContentsOf,
  isAsked,
  type PackPicks,
  picksOfContents,
  positionStatesOf,
  stillOpen,
  unitsPicked,
  withChoice,
  withOneFewer,
  withOneMore,
} from '../../src';

const choice = (variantId: string, orderable = true) => ({ variantId, orderable });
const SHIRT = { position: 0, quantity: 1, choices: [choice('31'), choice('32')] };
const CAPS = { position: 1, quantity: 3, choices: [choice('41'), choice('42'), choice('43', false)] };
const PINNED_RED = { position: 2, quantity: 1, choices: [choice('31')] };

const stateOf = (position: typeof SHIRT, picks: PackPicks = {}) => {
  const [state] = positionStatesOf([position], picks);
  if (state === undefined) throw new Error('no position');
  return state;
};

describe('choosing the products of a pack', () => {
  it('replaces the choice of a single unit', () => {
    const state = stateOf(SHIRT, { 0: [{ variantId: '31', quantity: 1 }] });

    expect(withChoice(state, '32')).toEqual([{ variantId: '32', quantity: 1 }]);
    expect(state.position.choices.every((each) => canTake(state, each))).toBe(true);
  });

  it('fills every open unit with a tap, then moves the split one by one', () => {
    const filled = withChoice(stateOf(CAPS), '41');
    const fewer = withOneFewer(stateOf(CAPS, { 1: filled }), '41');
    const split = withOneMore(stateOf(CAPS, { 1: fewer }), '42');

    expect(filled).toEqual([{ variantId: '41', quantity: 3 }]);
    expect(split).toEqual([
      { variantId: '41', quantity: 2 },
      { variantId: '42', quantity: 1 },
    ]);
  });

  it('gives a tap only the units still open', () => {
    const state = stateOf(CAPS, { 1: [{ variantId: '41', quantity: 2 }] });

    expect(withChoice(state, '42')).toEqual([
      { variantId: '41', quantity: 2 },
      { variantId: '42', quantity: 1 },
    ]);
  });

  it('never goes below none', () => {
    const one = stateOf(CAPS, { 1: [{ variantId: '41', quantity: 1 }] });

    expect(withOneFewer(one, '41')).toEqual([]);
    expect(withOneFewer(stateOf(CAPS), '41')).toEqual([]);
    expect(unitsPicked(one, '42')).toBe(0);
  });

  it('packs a position with one choice as it is, sold out or not', () => {
    const soldOut = { ...PINNED_RED, quantity: 3, choices: [choice('31', false)] };

    expect([PINNED_RED, soldOut, SHIRT].map(isAsked)).toEqual([false, false, true]);
    expect(stateOf(soldOut)).toMatchObject({ units: [{ variantId: '31', quantity: 3 }], open: 0 });
  });

  it('takes nothing more once every unit is chosen, and nothing that cannot be ordered', () => {
    const full = stateOf(CAPS, { 1: [{ variantId: '41', quantity: 3 }] });

    expect(withOneMore(full, '42')).toEqual(full.units);
    expect(CAPS.choices.some((each) => canTake(full, each))).toBe(false);
    expect(canTake(stateOf(CAPS), choice('43', false))).toBe(false);
  });

  it('drops the picks a changed pack no longer allows, and opens their units', () => {
    const state = stateOf(CAPS, {
      1: [
        { variantId: '99', quantity: 1 },
        { variantId: '42', quantity: 2 },
      ],
    });

    expect(unitsPicked(state, '42')).toBe(2);
    expect(state.open).toBe(1);
  });

  it('opens the units of a choice that sold out, and keeps what still fits a new number of units', () => {
    const picks = { 1: [{ variantId: '41', quantity: 3 }] };
    const soldOut = { ...CAPS, choices: [choice('41', false), choice('42')] };

    expect(stateOf(soldOut, picks).open).toBe(3);
    expect(stateOf({ ...CAPS, quantity: 4 }, picks).open).toBe(1);
    expect(stateOf({ ...CAPS, quantity: 2 }, picks).units).toEqual([{ variantId: '41', quantity: 2 }]);
  });

  it('has contents only when nothing is open, the units of one variant added up and sorted', () => {
    const picks = { 0: [{ variantId: '31', quantity: 1 }], 1: [{ variantId: '42', quantity: 3 }] };
    const states = positionStatesOf([CAPS, SHIRT, PINNED_RED], picks);

    expect(chosenContentsOf(states)).toEqual([
      { variantId: '31', quantity: 2 },
      { variantId: '42', quantity: 3 },
    ]);
    expect(chosenContentsOf(positionStatesOf([CAPS, SHIRT], {}))).toBeNull();
    expect(stillOpen(positionStatesOf([CAPS, SHIRT, PINNED_RED], {}))).toHaveLength(2);
    expect(chosenContentsOf([])).toBeNull();
  });

  it('finds the picks behind contents, leaving what is packed without a choice aside', () => {
    const positions = [SHIRT, CAPS, PINNED_RED];
    const contents = [
      { variantId: '31', quantity: 2 },
      { variantId: '41', quantity: 1 },
      { variantId: '42', quantity: 2 },
    ];

    const picks = picksOfContents(positions, contents);

    expect(chosenContentsOf(positionStatesOf(positions, picks))).toEqual(contents);
  });
});
