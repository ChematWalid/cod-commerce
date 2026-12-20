import { describe, expect, it } from 'vitest';
import { COD_ORDER_STATES, ORDER_STATUSES, apiStatusOf, codOrderStateOf } from '../../src/index';

describe('order status map (D4101)', () => {
  it('lists the nine cod_order states', () => {
    expect([...COD_ORDER_STATES]).toEqual([
      'Pending',
      'Confirmed',
      'Scheduled',
      'Cancelled',
      'PartiallyShipped',
      'Shipped',
      'PartiallyDelivered',
      'Delivered',
      'Returned',
    ]);
  });

  it('maps every cod_order state to an API status', () => {
    const mapped = Object.fromEntries(COD_ORDER_STATES.map((state) => [state, apiStatusOf(state)]));

    expect(mapped).toEqual({
      Pending: 'pending',
      Confirmed: 'confirmed',
      Scheduled: 'scheduled',
      Cancelled: 'canceled',
      PartiallyShipped: 'dispatched',
      Shipped: 'dispatched',
      PartiallyDelivered: 'delivered',
      Delivered: 'delivered',
      Returned: 'returned',
    });
  });

  it('round-trips every API status that is an order', () => {
    for (const status of ORDER_STATUSES.filter((value) => value !== 'abandoned')) {
      const state = codOrderStateOf(status);

      expect(state).not.toBeNull();
      expect(apiStatusOf(state ?? 'Pending')).toBe(status);
    }
  });

  it('round-trips every whole (non-partial) state', () => {
    for (const state of COD_ORDER_STATES.filter((value) => !value.startsWith('Partially'))) {
      expect(codOrderStateOf(apiStatusOf(state))).toBe(state);
    }
  });

  it('maps a partial state back to its whole state', () => {
    expect(codOrderStateOf(apiStatusOf('PartiallyShipped'))).toBe('Shipped');
    expect(codOrderStateOf(apiStatusOf('PartiallyDelivered'))).toBe('Delivered');
  });

  it('has no order state for abandoned, which is a checkout, not an order', () => {
    expect(codOrderStateOf('abandoned')).toBeNull();
  });
});
