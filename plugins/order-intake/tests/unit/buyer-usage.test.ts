import { describe, expect, it } from 'vitest';
import { perBuyerUsesOf } from '../../domain/buyer-usage';

describe('perBuyerUsesOf (D3416)', () => {
  it('per-buyer usage sums applied offers', () => {
    // Arrange
    const orders = [[{ offerId: '42' }, { offerId: '7', code: 'SAVE' }], [{ offerId: '42' }], []];

    // Act
    const uses = perBuyerUsesOf(orders, ['42', '7']);

    // Assert
    expect(uses).toEqual(
      new Map([
        ['42', 2],
        ['7', 1],
      ]),
    );
  });

  it('leaves out offers that were not asked for and offers never used', () => {
    // Arrange
    const orders = [[{ offerId: '42' }, { offerId: '99' }]];

    // Act
    const uses = perBuyerUsesOf(orders, ['42', '5']);

    // Assert
    expect(uses).toEqual(new Map([['42', 1]]));
  });

  it('answers an empty map for a buyer without orders', () => {
    // Act
    const uses = perBuyerUsesOf([], ['42']);

    // Assert
    expect(uses.size).toBe(0);
  });
});
