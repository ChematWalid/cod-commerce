import { describe, expect, it } from 'vitest';
import { COD_ORDER_STATES, ORDER_TRANSITIONS, isLegalTransition, type CodOrderState } from '../../src/index';

/** ADR 0009 §1 restricted to the cod_order states, with the COD guards applied (no cancel once shipped). */
const LEGAL: Readonly<Record<CodOrderState, readonly CodOrderState[]>> = {
  Pending: ['Scheduled', 'Confirmed', 'Cancelled'],
  Scheduled: ['Pending', 'Confirmed', 'Cancelled'],
  Confirmed: ['Pending', 'Cancelled', 'PartiallyShipped', 'Shipped'],
  Cancelled: ['Pending'],
  PartiallyShipped: ['Shipped', 'PartiallyDelivered', 'Delivered'],
  Shipped: ['PartiallyDelivered', 'Delivered', 'Returned'],
  PartiallyDelivered: ['Delivered'],
  Delivered: [],
  Returned: [],
};

describe('order transitions (ADR 0009)', () => {
  it('declares exactly the ADR table', () => {
    expect(ORDER_TRANSITIONS).toEqual(LEGAL);
  });

  const pairs = COD_ORDER_STATES.flatMap((from) => COD_ORDER_STATES.map((to) => [from, to] as const));

  it.each(pairs)('%s -> %s follows the table', (from, to) => {
    expect(isLegalTransition(from, to)).toBe(LEGAL[from].includes(to));
  });

  it('refuses the transitions COD forbids', () => {
    expect(isLegalTransition('Delivered', 'Pending')).toBe(false);
    expect(isLegalTransition('Shipped', 'Cancelled')).toBe(false);
    expect(isLegalTransition('Pending', 'Shipped')).toBe(false);
    expect(isLegalTransition('Pending', 'Pending')).toBe(false);
  });

  it('allows a restore of a cancelled order', () => {
    expect(isLegalTransition('Cancelled', 'Pending')).toBe(true);
  });
});
