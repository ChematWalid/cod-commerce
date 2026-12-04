import { COD_ORDER_STATES, isLegalTransition } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { ORDER_OPS_ERROR_CODES } from '../../domain/constants';
import { IllegalTransitionError } from '../../domain/errors';
import { transitionStep } from '../../domain/transitions';

const pairs = COD_ORDER_STATES.flatMap((from) => COD_ORDER_STATES.map((to) => [from, to] as const));

describe('transitionStep', () => {
  it.each(pairs.filter(([from, to]) => from !== to))('decides %s -> %s from the shared table', (from, to) => {
    // Arrange
    const legal = isLegalTransition(from, to);

    // Act
    const step = (): string => transitionStep(from, to);

    // Assert
    if (legal) expect(step()).toBe('move');
    else expect(step).toThrow(IllegalTransitionError);
  });

  it.each(COD_ORDER_STATES)('treats asking for the state %s an order already holds as a no-op', (state) => {
    // Act
    const step = transitionStep(state, state);

    // Assert: confirming a confirmed order twice is not an error
    expect(step).toBe('already-there');
  });

  it.each([
    ['Delivered', 'Pending'],
    ['Shipped', 'Cancelled'],
  ] as const)('refuses %s -> %s with the illegal-transition code', (from, to) => {
    // Act
    const refuse = (): string => transitionStep(from, to);

    // Assert
    expect(refuse).toThrow(expect.objectContaining({ code: ORDER_OPS_ERROR_CODES.ILLEGAL_TRANSITION, from, to }));
  });

  it('lets a cancelled order be restored to pending', () => {
    // Act
    const step = transitionStep('Cancelled', 'Pending');

    // Assert
    expect(step).toBe('move');
  });
});
