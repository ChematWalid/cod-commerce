import { describe, expect, it } from 'vitest';
import { blockedReasonOf, itemsLockedOf, mayTypeShippingOf } from '../../dashboard/order-create/model/edit-access';
import { ORDER } from './order-create-fixtures';

describe('edit access', () => {
  it('blocks a masked order, a closed one and a caller without edit, each with its own sentence', () => {
    const masked = { ...ORDER, buyer: { ...ORDER.buyer, phone: null } };
    const closed = { ...ORDER, allowedActions: [], editReach: 'note-only' };
    const denied = { ...ORDER, allowedActions: [] };

    expect(blockedReasonOf(masked)?.bodyId).toBe('order-ops.form-edit-blocked-masked');
    expect(blockedReasonOf(closed)?.bodyId).toBe('order-ops.form-edit-blocked-closed');
    expect(blockedReasonOf(denied)?.bodyId).toBe('order-ops.form-edit-blocked-denied');
    expect(blockedReasonOf(ORDER)).toBeNull();
  });

  it('locks items once the server narrows the reach, and offers a typed delivery price only with the discount action', () => {
    expect(itemsLockedOf(ORDER)).toBe(false);
    expect(itemsLockedOf({ ...ORDER, editReach: 'contact' })).toBe(true);
    expect(mayTypeShippingOf(ORDER)).toBe(true);
    expect(mayTypeShippingOf({ ...ORDER, allowedActions: ['edit'] })).toBe(false);
  });
});

