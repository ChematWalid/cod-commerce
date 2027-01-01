import { describe, expect, it } from 'vitest';
import {
  blockedReasonOf,
  editNoticeIdOf,
  formLocksOf,
  mayTypeShippingOf,
  waitsForParcelAnswer,
} from '../../dashboard/order-create/model/edit-access';
import { ORDER } from './order-create-fixtures';

describe('edit access', () => {
  it('blocks a masked order, a closed one, a shipped one and a caller without edit, each with its own sentence', () => {
    const masked = { ...ORDER, buyer: { ...ORDER.buyer, phone: null } };
    const closed = { ...ORDER, allowedActions: [], editReach: 'note-only' };
    const denied = { ...ORDER, allowedActions: [] };
    const shipped = { ...denied, editReach: 'contact' };

    expect(blockedReasonOf(masked)?.bodyId).toBe('order-ops.form-edit-blocked-masked');
    expect(blockedReasonOf(closed)?.bodyId).toBe('order-ops.form-edit-blocked-closed');
    expect(blockedReasonOf(denied)?.bodyId).toBe('order-ops.form-edit-blocked-denied');
    expect(blockedReasonOf(shipped)?.bodyId).toBe('order-ops.form-edit-blocked-shipped');
    expect(blockedReasonOf(ORDER)).toBeNull();
  });

  it('names the settled payment, not the role, when nothing can be edited because of it', () => {
    const settled = { ...ORDER, allowedActions: [], paymentEditable: false };

    expect(blockedReasonOf(settled)?.bodyId).toBe('order-ops.form-edit-blocked-payment');
    expect(blockedReasonOf({ ...settled, editReach: 'contact' })?.bodyId).toBe('order-ops.form-edit-blocked-payment');
    expect(blockedReasonOf({ ...settled, editReach: 'note-only' })?.bodyId).toBe('order-ops.form-edit-blocked-closed');
  });

  it('names the parcel nobody answered for, not a parcel at the carrier, while it locks the products', () => {
    const inDoubt = { ...ORDER, allowedActions: ['edit'], editReach: 'contact', awaitsParcelAnswer: true };
    const editable = { ...inDoubt, editReach: 'all' };

    expect([inDoubt, editable].map(waitsForParcelAnswer)).toEqual([true, false]);
    expect(blockedReasonOf(inDoubt)).toBeNull();
    expect(editNoticeIdOf(inDoubt)).toBe('order-ops.form-edit-parcel-in-doubt');
  });

  it('opens for either edit action', () => {
    expect(blockedReasonOf({ ...ORDER, allowedActions: ['edit_items'] })).toBeNull();
    expect(blockedReasonOf({ ...ORDER, allowedActions: ['edit'] })).toBeNull();
  });

  it('locks what the member may not change, and says it', () => {
    const itemsOnly = { ...ORDER, allowedActions: ['edit_items'] };
    const detailsOnly = { ...ORDER, allowedActions: ['edit'] };
    const shipped = { ...detailsOnly, editReach: 'contact' };

    expect([ORDER, itemsOnly, detailsOnly, shipped].map(formLocksOf)).toEqual([
      { contact: false, destination: false, lines: false },
      { contact: true, destination: true, lines: false },
      { contact: false, destination: false, lines: true },
      { contact: false, destination: true, lines: true },
    ]);
    expect([ORDER, itemsOnly, detailsOnly, shipped].map(editNoticeIdOf)).toEqual([
      null,
      'order-ops.form-edit-items-only',
      'order-ops.form-edit-details-only',
      'order-ops.form-edit-reach-contact',
    ]);
  });

  it('offers a typed delivery price only with the discount action, and to who may change the delivery', () => {
    expect(mayTypeShippingOf(ORDER)).toBe(true);
    expect(mayTypeShippingOf({ ...ORDER, allowedActions: ['edit'] })).toBe(false);
    expect(mayTypeShippingOf({ ...ORDER, allowedActions: ['edit_items', 'discount'] })).toBe(false);
  });
});
