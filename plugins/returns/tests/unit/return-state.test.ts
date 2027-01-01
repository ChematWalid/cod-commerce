import type { ReturnKind, ReturnState } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { isCancellable, lastFailedExchangeOf, returnOfExchange } from '../../domain/return-state';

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
    [
      'it still, after a return that was undone',
      [past('1', 'exchange', 'void'), past('2', 'after-delivery', 'reversed')],
      '1',
    ],
    ['it still, after its refused units came back', [past('1', 'exchange', 'void'), past('2', 'refused', 'open')], '1'],
    ['none for a delivered exchange', [past('1', 'exchange', 'open')], undefined],
  ])('is %s', (_case, returns, id) => {
    expect(lastFailedExchangeOf(returns)?.id).toBe(id);
  });
});

it('finds the return that stands for an exchange, never the one undone', () => {
  const returns = [
    { id: '1', state: 'reversed', exchangeOrderId: '9' },
    { id: '2', state: 'open', exchangeOrderId: '8' },
    { id: '3', state: 'planned', exchangeOrderId: '9' },
  ] as const;

  expect(returnOfExchange(returns, '9')?.id).toBe('3');
  expect(returnOfExchange(returns, '7')).toBeUndefined();
});

describe('whether a return can be cancelled (R2, R18)', () => {
  const kinds = ['after-delivery', 'undelivered', 'exchange', 'refused'] as const;
  const states = ['planned', 'open', 'processed', 'void', 'reversed'] as const;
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
