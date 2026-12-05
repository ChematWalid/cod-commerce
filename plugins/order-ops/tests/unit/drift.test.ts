import { describe, expect, it } from 'vitest';
import { driftOf, type OrderStatePair } from '../../domain/drift';

const pair = (orderId: string, codStatus: string, vendureState: string): OrderStatePair => ({
  orderId,
  businessId: '7',
  codStatus,
  vendureState,
});

describe('driftOf (ADR 0009: cod_order.status mirrors the Vendure order state)', () => {
  it('reports no drift when every row names its order state', () => {
    // Arrange
    const rows = [pair('1', 'Pending', 'Pending'), pair('2', 'Delivered', 'Delivered')];

    // Act / Assert
    expect(driftOf(rows)).toEqual([]);
  });

  it('reports a row whose status differs from its order state', () => {
    // Arrange
    const rows = [pair('1', 'Pending', 'Pending'), pair('2', 'Confirmed', 'Cancelled')];

    // Act
    const drift = driftOf(rows);

    // Assert
    expect(drift).toEqual([{ orderId: '2', businessId: '7', codStatus: 'Confirmed', vendureState: 'Cancelled' }]);
  });

  it('ignores an order in a Vendure state no cod_order row mirrors (a modification in flight)', () => {
    // Arrange
    const rows = [pair('1', 'Confirmed', 'Modifying')];

    // Act / Assert
    expect(driftOf(rows)).toEqual([]);
  });

  it('still reports a row whose own status is not a COD state', () => {
    // Arrange
    const rows = [pair('1', 'Bogus', 'Pending')];

    // Act / Assert
    expect(driftOf(rows)).toHaveLength(1);
  });
});
