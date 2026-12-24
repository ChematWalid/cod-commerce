import { describe, expect, it } from 'vitest';
import { verdictOf } from '../../domain/create-answer';

const REFERENCE = '9001';

describe('verdictOf', () => {
  it('takes a yes only with a number to follow the parcel by', () => {
    // Act
    const verdict = verdictOf({ [REFERENCE]: { success: true, tracking: 'yal-1', order_id: REFERENCE } }, REFERENCE);

    // Assert
    expect(verdict).toEqual({ kind: 'accepted', trackingNumber: 'yal-1' });
  });

  it.each([
    { success: false, message: 'x' },
    { success: false, tracking: null },
  ])('takes %j for a no', (entry) => {
    expect(verdictOf({ [REFERENCE]: entry }, REFERENCE)).toEqual({ kind: 'refused', namesParcel: false });
  });

  it('says when a no names a parcel all the same', () => {
    // Act
    const verdict = verdictOf({ [REFERENCE]: { success: false, tracking: 'yal-1' } }, REFERENCE);

    // Assert
    expect(verdict).toEqual({ kind: 'refused', namesParcel: true });
  });

  it.each([
    { success: true, tracking: null },
    { success: true, tracking: '' },
    { success: 'false' },
    { tracking: 'yal-1' },
    null,
  ])('takes %j for unclear', (entry) => {
    expect(verdictOf({ [REFERENCE]: entry }, REFERENCE)).toEqual({ kind: 'unclear' });
  });

  it('takes a reference the answer does not name for unclear', () => {
    expect(verdictOf({ other: { success: false } }, REFERENCE)).toEqual({ kind: 'unclear' });
    expect(verdictOf({}, 'constructor')).toEqual({ kind: 'unclear' });
  });
});
