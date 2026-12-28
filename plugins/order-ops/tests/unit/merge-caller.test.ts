import { toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { ActionCaller } from '../../application/action-caller';
import { mergeCallerOf } from '../../application/merge/order-merge.service';

const A = { businessId: toBusinessId('1') };

describe('mergeCallerOf (D4807)', () => {
  it('reaches only stores holding both edit and cancel, and keeps either assignment', () => {
    const edit: ActionCaller = {
      scope: A,
      storeIds: ['1', '2', '3'],
      assigned: { storeIds: ['2'], administratorId: '7' },
    };
    const cancel = { storeIds: ['1', '3'], assigned: { storeIds: ['3'], administratorId: '7' } };

    const merged = mergeCallerOf(edit, cancel);

    expect(merged).toEqual({
      scope: A,
      storeIds: ['1', '3'],
      assigned: { storeIds: ['2', '3'], administratorId: '7' },
    });
    expect(mergeCallerOf({ scope: A, storeIds: ['1'] }, { storeIds: ['1'] })).toEqual({ scope: A, storeIds: ['1'] });
  });
});
