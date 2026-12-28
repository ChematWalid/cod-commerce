import { packContentsSchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  canTake,
  chosenPackOf,
  type PackPicks,
  type PositionState,
  positionStatesOf,
  stillOpen,
  unitsPicked,
  withChoice,
  withOneFewer,
  withOneMore,
} from '../../src/client/pack-selection';
import { packFixture, SOLD_OUT } from '../support/storefront-fixtures';

const [RED, BLUE, GREEN, SMALL, MEDIUM] = ['71', '72', '73', '81', '82'];
const PACK = packFixture();

function stateAt(position: number, picks: PackPicks = {}): PositionState {
  const state = positionStatesOf(PACK, picks)[position];
  if (state === undefined) throw new Error('no such position');
  return state;
}

const caps = (...units: [string, number][]): PositionState =>
  stateAt(0, { 0: units.map(([variantId, quantity]) => ({ variantId, quantity })) });

describe('a position of two units', () => {
  it('is filled by one tap', () => {
    expect(withChoice(caps(), RED)).toEqual([{ variantId: RED, quantity: 2 }]);
  });

  it('gives one of each after − on one and + on the other', () => {
    const fewer = withOneFewer(caps([RED, 2]), RED);
    const more = withOneMore(stateAt(0, { 0: fewer }), BLUE);

    expect(more).toEqual([
      { variantId: RED, quantity: 1 },
      { variantId: BLUE, quantity: 1 },
    ]);
  });

  it('gives a tap only the units still open', () => {
    expect(withChoice(caps([RED, 1]), BLUE)).toEqual([
      { variantId: RED, quantity: 1 },
      { variantId: BLUE, quantity: 1 },
    ]);
  });

  it('never holds more than two', () => {
    const full = caps([RED, 2]);

    expect(withOneMore(full, BLUE)).toEqual(full.units);
    expect(full.position.choices.some((choice) => canTake(full, choice))).toBe(false);
    expect(caps([RED, 5]).units).toEqual([{ variantId: RED, quantity: 2 }]);
  });

  it('never goes below none', () => {
    expect(withOneFewer(caps([RED, 1]), RED)).toEqual([]);
    expect(withOneFewer(caps(), RED)).toEqual([]);
  });

  it('cannot take a choice the server says cannot be ordered', () => {
    const state = caps();

    expect(state.position.choices.map((choice) => canTake(state, choice))).toEqual([true, true, false]);
  });
});

describe('a position of one unit', () => {
  it('moves to the choice tapped last', () => {
    const small = stateAt(1, { 1: withChoice(stateAt(1), SMALL) });

    expect(withChoice(small, MEDIUM)).toEqual([{ variantId: MEDIUM, quantity: 1 }]);
    expect(small.position.choices.every((choice) => canTake(small, choice))).toBe(true);
  });
});

describe('what a pack holds once chosen', () => {
  const picks: PackPicks = {
    0: [
      { variantId: RED, quantity: 1 },
      { variantId: BLUE, quantity: 1 },
    ],
    1: [{ variantId: MEDIUM, quantity: 1 }],
  };

  it('is nothing while a choice is open, and names which', () => {
    const states = positionStatesOf(PACK, { 0: [{ variantId: RED, quantity: 1 }] });

    expect(chosenPackOf(states)).toBeNull();
    expect(stillOpen(states).map(({ position, open }) => [position.productName, open])).toEqual([
      ['Cap', 1],
      ['Shirt', 1],
    ]);
  });

  it('names each variant once, a pinned one and the same one chosen counted together', () => {
    const chosen = chosenPackOf(positionStatesOf(PACK, picks));

    expect(packContentsSchema.parse(chosen?.contents)).toEqual([
      { variantId: RED, quantity: 4 },
      { variantId: BLUE, quantity: 1 },
      { variantId: MEDIUM, quantity: 1 },
    ]);
    expect(chosen?.packed).toEqual([
      { name: 'Cap', variantLabel: 'Red', quantity: 1 },
      { name: 'Cap', variantLabel: 'Blue', quantity: 1 },
      { name: 'Shirt', variantLabel: 'M', quantity: 1 },
      { name: 'Mug', variantLabel: 'Red', quantity: 3 },
    ]);
  });

  it('is nothing for a pack that holds nothing', () => {
    expect(chosenPackOf(positionStatesOf({ positions: [] }, {}))).toBeNull();
    expect(chosenPackOf(positionStatesOf(null, {}))).toBeNull();
  });
});

describe('a pack that changed under the choice', () => {
  const changedCaps = (choices: PositionState['position']['choices'], quantity = 2) =>
    positionStatesOf(
      { positions: [{ ...stateAt(0).position, choices, quantity }] },
      { 0: [{ variantId: RED, quantity: 2 }] },
    )[0];
  const { choices } = stateAt(0).position;

  it('asks again for a choice that is gone or sold out', () => {
    const gone = changedCaps(choices.filter(({ variantId }) => variantId !== RED));
    const soldOut = changedCaps(
      choices.map((choice) => (choice.variantId === RED ? { ...choice, ...SOLD_OUT } : choice)),
    );

    expect([gone?.open, soldOut?.open]).toEqual([2, 2]);
  });

  it('keeps what still fits when it holds more or fewer units', () => {
    expect(changedCaps(choices, 3)?.open).toBe(1);
    expect(changedCaps(choices, 1)?.units).toEqual([{ variantId: RED, quantity: 1 }]);
  });

  it('counts none of a choice never made', () => {
    expect(unitsPicked(caps([RED, 2]), GREEN)).toBe(0);
  });
});
