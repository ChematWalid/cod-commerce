import { describe, expect, it } from 'vitest';
import { canTakeManually, skipReasonOf } from '../../domain/eligibility';
import { member } from './member-fixture';

const STORE = '10';
const OTHER_STORE = '11';

describe('skipReasonOf', () => {
  it('takes an active, receiving member under the limit with orders.view on the store', () => {
    // Arrange
    const candidate = member('1', { maxOpenOrders: 3, ordersView: { storeAccess: 'some', storeIds: [STORE] } });

    // Act
    const reason = skipReasonOf(candidate, STORE, 2);

    // Assert
    expect(reason).toBeNull();
  });

  it.each([
    ['inactive', member('1', { active: false }), 0],
    ['paused', member('1', { receivingOrders: false }), 0],
    ['no-order-access', member('1', { ordersView: null }), 0],
    ['no-order-access', member('1', { ordersView: { storeAccess: 'some', storeIds: [OTHER_STORE] } }), 0],
    ['at-limit', member('1', { maxOpenOrders: 2 }), 2],
  ] as const)('skips a member with reason %s', (expected, candidate, openCount) => {
    // Act
    const reason = skipReasonOf(candidate, STORE, openCount);

    // Assert
    expect(reason).toBe(expected);
  });
});

describe('canTakeManually', () => {
  it('accepts a paused member at the limit with orders.view on the store', () => {
    // Arrange
    const paused = member('1', { receivingOrders: false, maxOpenOrders: 0 });

    // Act
    const accepted = canTakeManually(paused, STORE);

    // Assert
    expect(accepted).toBe(true);
  });

  it('refuses a member without orders.view on the store', () => {
    // Arrange
    const elsewhere = member('1', { ordersView: { storeAccess: 'some', storeIds: [OTHER_STORE] } });

    // Act
    const accepted = canTakeManually(elsewhere, STORE);

    // Assert
    expect(accepted).toBe(false);
  });

  it('refuses an inactive member', () => {
    // Act
    const accepted = canTakeManually(member('1', { active: false }), STORE);

    // Assert
    expect(accepted).toBe(false);
  });
});
