import { packContentsSchema, type PackPicks, positionStatesOf, stillOpen } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { chosenPackOf } from '../../src/client/pack-selection';
import { packFixture } from '../support/storefront-fixtures';

const [RED, BLUE, MEDIUM] = ['71', '72', '82'];
const PACK = packFixture();

describe('what a pack holds once chosen', () => {
  const picks: PackPicks = {
    0: [
      { variantId: RED, quantity: 1 },
      { variantId: BLUE, quantity: 1 },
    ],
    1: [{ variantId: MEDIUM, quantity: 1 }],
  };

  it('is nothing while a choice is open, and names which', () => {
    const states = positionStatesOf(PACK.positions, { 0: [{ variantId: RED, quantity: 1 }] });

    expect(chosenPackOf(states)).toBeNull();
    expect(stillOpen(states).map(({ position, open }) => [position.productName, open])).toEqual([
      ['Cap', 1],
      ['Shirt', 1],
    ]);
  });

  it('names each variant once, a pinned one and the same one chosen counted together', () => {
    const chosen = chosenPackOf(positionStatesOf(PACK.positions, picks));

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
    expect(chosenPackOf([])).toBeNull();
  });
});
