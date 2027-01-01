import { describe, expect, it } from 'vitest';
import { joinedReachOf } from '../../application/action-caller';

describe('joinedReachOf', () => {
  it('reaches the stores of either permission, assigned-only where either says so', () => {
    const reach = joinedReachOf([
      { storeIds: ['1', '2'], assigned: { storeIds: ['2'], administratorId: '7' } },
      undefined,
      { storeIds: ['2', '3'], assigned: { storeIds: ['2', '3'], administratorId: '7' } },
    ]);

    expect(reach).toEqual({ storeIds: ['1', '2', '3'], assigned: { storeIds: ['2', '3'], administratorId: '7' } });
  });

  it('reaches nothing when no permission is held anywhere', () => {
    expect(joinedReachOf([undefined, undefined])).toBeUndefined();
  });

  it('limits no store to an assignment when neither does', () => {
    expect(joinedReachOf([{ storeIds: ['1'] }, { storeIds: ['1'] }])).toEqual({ storeIds: ['1'] });
  });
});
