import { COD_ORDER_STATES, type CodOrderState } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { isCodOrderState, statusTopicsOf, stockEffectOf } from '../../domain/order-moves';

describe('order moves', () => {
  it('knows the read-model states and not Vendure cart or payment states', () => {
    // Act
    const known = ['Pending', 'Returned', 'ArrangingPayment', 'PaymentAuthorized', 'AddingItems', 'Modifying'].filter(
      isCodOrderState,
    );

    // Assert
    expect(known).toEqual(['Pending', 'Returned']);
  });

  it.each<[CodOrderState, CodOrderState, string]>([
    ['Pending', 'Cancelled', 'release'],
    ['Scheduled', 'Cancelled', 'release'],
    ['Confirmed', 'Cancelled', 'release'],
    ['Cancelled', 'Pending', 'allocate'],
    ['Pending', 'Confirmed', 'none'],
    ['Confirmed', 'Pending', 'none'],
    ['Shipped', 'Returned', 'none'],
  ])('a move from %s to %s does %s to the stock', (from, to, effect) => {
    // Act
    const actual = stockEffectOf(from, to);

    // Assert
    expect(actual).toBe(effect);
  });

  it('releases stock only when a placed, not shipped order is cancelled', () => {
    // Act
    const releasing = COD_ORDER_STATES.filter((from) => stockEffectOf(from, 'Cancelled') === 'release');

    // Assert
    expect(releasing).toEqual(['Pending', 'Confirmed', 'Scheduled']);
  });

  it.each<[CodOrderState, CodOrderState, boolean, string[]]>([
    ['Pending', 'Confirmed', true, ['order.status_changed', 'order.confirmed']],
    ['Pending', 'Confirmed', false, ['order.status_changed']],
    ['Confirmed', 'Cancelled', false, ['order.status_changed', 'order.canceled']],
    ['Pending', 'Scheduled', false, ['order.status_changed', 'order.scheduled']],
    ['Cancelled', 'Pending', false, ['order.status_changed', 'order.restored']],
    ['Confirmed', 'Pending', false, ['order.status_changed']],
    ['Shipped', 'Returned', false, ['order.status_changed', 'order.returned']],
    ['Shipped', 'Delivered', false, ['order.status_changed', 'order.delivered']],
  ])('a move from %s to %s (first confirm %s) writes %j', (from, to, firstConfirm, topics) => {
    // Act
    const actual = statusTopicsOf(from, to, firstConfirm);

    // Assert
    expect(actual).toEqual(topics);
  });
});
