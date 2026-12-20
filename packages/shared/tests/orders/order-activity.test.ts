import { describe, expect, it } from 'vitest';
import {
  ACTIVITY_ACTIONS,
  ACTIVITY_ENTITY_TYPES,
  cancelReasonActivityDiffSchema,
  customStatusActivityDiffSchema,
  orderActivityDiffSchema,
  orderSettingsActivityDiffSchema,
} from '../../src/index';

describe('order activity (D4113)', () => {
  it('writes rows about an order and its settings', () => {
    expect(ACTIVITY_ENTITY_TYPES.ORDER).toBe('order');
    expect(ACTIVITY_ENTITY_TYPES.CANCEL_REASON).toBe('cancel-reason');
    expect(ACTIVITY_ENTITY_TYPES.CUSTOM_STATUS).toBe('custom-status');
    expect(ACTIVITY_ENTITY_TYPES.ORDER_SETTINGS).toBe('order-settings');
  });

  it('names the order, the states and the changed fields, never a note', () => {
    const diff = { codOrderId: '1234567890123', from: 'Pending', to: 'Cancelled', changedFields: ['status'] };

    expect(orderActivityDiffSchema.parse(diff)).toEqual(diff);
    expect(orderActivityDiffSchema.safeParse({ ...diff, note: 'buyer was rude' }).success).toBe(false);
    expect(orderActivityDiffSchema.safeParse({ ...diff, changedFields: ['cancelNoteText'] }).success).toBe(false);
  });

  it('names the kept and the merged order of a merge, nothing else (D4806)', () => {
    const diff = { codOrderId: '11', from: null, to: null, changedFields: ['lines'], mergedOrderId: '12' };

    expect(ACTIVITY_ACTIONS.ORDER_MERGED).toBe('orders.order.merged');
    expect(orderActivityDiffSchema.parse(diff)).toEqual(diff);
    expect(orderActivityDiffSchema.safeParse({ ...diff, mergedNumber: 'A-12' }).success).toBe(false);
    expect(orderActivityDiffSchema.safeParse({ ...diff, mergedOrderId: 'x y' }).success).toBe(false);
  });

  it('names a settings row and its changed fields', () => {
    expect(
      cancelReasonActivityDiffSchema.safeParse({ cancelReasonId: '42', name: 'أخرى', changedFields: ['askForNote'] })
        .success,
    ).toBe(true);
    expect(
      customStatusActivityDiffSchema.safeParse({ customStatusId: '42', name: 'No answer', changedFields: ['color'] })
        .success,
    ).toBe(true);
    expect(orderSettingsActivityDiffSchema.safeParse({ changedFields: ['useLabelStatuses'] }).success).toBe(true);
    expect(orderSettingsActivityDiffSchema.safeParse({ changedFields: [], extra: 1 }).success).toBe(false);
  });
});
