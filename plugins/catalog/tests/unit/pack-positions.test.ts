import { describe, expect, it } from 'vitest';
import { type PackChoiceRow, positionsOf } from '../../domain/pack-positions';

const row = (overrides: Partial<PackChoiceRow> = {}): PackChoiceRow => ({
  position: 0,
  productId: '11',
  quantity: 1,
  isOpen: true,
  choice: { variantId: '111', unitsNeeded: 1, listPrice: 2000 },
  ...overrides,
});

describe('positionsOf (D6712, D6713)', () => {
  it('gathers the choices of each position', () => {
    // Arrange
    const blue = { variantId: '112', unitsNeeded: 1, listPrice: 2100 };
    const cap = { variantId: '121', unitsNeeded: 2, listPrice: 500 };

    // Act
    const positions = positionsOf([
      row(),
      row({ choice: blue }),
      row({ position: 1, productId: '12', quantity: 2, isOpen: false, choice: cap }),
    ]);

    // Assert
    expect(positions).toEqual([
      { position: 0, productId: '11', quantity: 1, isOpen: true, choices: [row().choice, blue] },
      { position: 1, productId: '12', quantity: 2, isOpen: false, choices: [cap] },
    ]);
  });

  it('answers no position at all when one of them has nothing to pick', () => {
    expect(positionsOf([row(), row({ position: 1, productId: '12', choice: null })])).toEqual([]);
  });

  it('answers no position for a pack without options', () => {
    expect(positionsOf([])).toEqual([]);
  });
});
