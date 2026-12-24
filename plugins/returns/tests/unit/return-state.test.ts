import type { ReturnKind, ReturnState } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { type GoodsFacts, goodsPlaceOf, isCancellable, lastFailedExchangeOf } from '../../domain/return-state';

const AT = new Date('2026-12-23T10:00:00Z');

describe('where the goods of an order are', () => {
  it.each<[string, Partial<GoodsFacts>, string]>([
    ['a Confirmed order', {}, 'away'],
    ['a Shipped order', { status: 'Shipped' }, 'away'],
    ['a Delivered order', { status: 'Delivered' }, 'delivered'],
    ['a Confirmed order whose parcel was delivered', { deliveredAt: AT }, 'delivered'],
    ['a Returned order', { status: 'Returned' }, 'back'],
    ['a Confirmed order whose parcel came back', { returnedAt: AT }, 'back'],
    ['an order delivered by hand whose parcel came back', { status: 'Delivered', returnedAt: AT }, 'back'],
    [
      'an order returned by hand whose parcel was delivered (R18)',
      { status: 'Returned', deliveredAt: AT },
      'delivered',
    ],
    ['a parcel delivered, then brought back', { deliveredAt: AT, returnedAt: AT }, 'back'],
  ])('reads %s', (_case, facts, place) => {
    expect(goodsPlaceOf({ status: 'Confirmed', deliveredAt: null, returnedAt: null, ...facts })).toBe(place);
  });
});

describe('the failed exchange whose goods may have come back anyway (D5323)', () => {
  const past = (id: string, kind: ReturnKind, state: ReturnState) => ({
    id,
    kind,
    state,
    exchangeOrderId: kind === 'exchange' ? '9' : null,
    items: [],
  });

  it.each([
    ['none without returns', [], undefined],
    ['the void one', [past('1', 'exchange', 'void')], '1'],
    ['the latest of two', [past('1', 'exchange', 'void'), past('2', 'exchange', 'void')], '2'],
    [
      'none once goods came back since',
      [past('1', 'exchange', 'void'), past('2', 'after-delivery', 'open')],
      undefined,
    ],
    [
      'it still, after a return cancelled as a mistake',
      [past('1', 'exchange', 'void'), past('2', 'after-delivery', 'void')],
      '1',
    ],
    ['none for a delivered exchange', [past('1', 'exchange', 'open')], undefined],
  ])('is %s', (_case, returns, id) => {
    expect(lastFailedExchangeOf(returns)?.id).toBe(id);
  });
});

describe('whether a return can be cancelled (R2, R18)', () => {
  const kinds = ['after-delivery', 'undelivered', 'exchange'] as const;
  const states = ['planned', 'open', 'processed', 'void'] as const;
  const places = ['back', 'delivered', 'away'] as const;

  it('is true only for an open return staff opened, or an undelivered one whose goods the buyer has', () => {
    // Arrange
    const cases = kinds.flatMap((kind) => states.flatMap((state) => places.map((place) => ({ kind, state, place }))));

    // Act
    const allowed = cases
      .filter(({ kind, state, place }) => isCancellable({ kind, state }, place))
      .map(({ kind, state, place }) => `${kind} ${state} ${place}`);

    // Assert
    expect(allowed).toEqual([
      'after-delivery open back',
      'after-delivery open delivered',
      'after-delivery open away',
      'undelivered open delivered',
    ]);
  });
});
