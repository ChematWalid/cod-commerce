import { describe, expect, it } from 'vitest';
import { verdictOf } from '../../domain/create-answer';

const REFERENCE = '9001';
const verdictFor = (entry: unknown) => verdictOf({ results: { [REFERENCE]: entry } }, REFERENCE);

describe('verdictOf', () => {
  it.each([
    { success: true, tracking: 'ECO1' },
    { success: true, tracking: 'ECO1', frais: null },
    { tracking: 'ECO1' },
  ])('needs only the number to follow the parcel by in %j', (entry) => {
    expect(verdictFor(entry)).toEqual({ kind: 'accepted', trackingNumber: 'ECO1' });
  });

  it.each([
    [{ telephone: ['x'], code_wilaya: ['x'], commune: ['x'] }, 'wrongPhone'],
    [{ commune: ['x'], code_wilaya: ['x'] }, 'provinceUnavailable'],
    [{ commune: ['x', 'y'] }, 'townUnavailable'],
    [{ montant: ['x'] }, 'carrierRejected'],
    [{ success: false, error: 10_002, message: 'x' }, 'provinceUnavailable'],
  ])('is sure of the refusal %j', (entry, reason) => {
    expect(verdictFor(entry)).toEqual({ kind: 'refused', reason, isSure: true });
  });

  it.each([
    [{ reference: ['x'] }, 'carrierRejected'],
    [{ reference: ['x'], telephone: ['x'] }, 'wrongPhone'],
    [{ telephone: ['x'], tracking: 'ECO1' }, 'wrongPhone'],
    [{ montant: ['x'], tracking: ['x'] }, 'carrierRejected'],
    [{ success: false, error: 10_009 }, 'carrierRejected'],
    [{ success: false }, 'carrierRejected'],
  ])('is not sure of the refusal %j, which may hide a parcel', (entry, reason) => {
    expect(verdictFor(entry)).toEqual({ kind: 'refused', reason, isSure: false });
  });

  it.each([
    { success: true },
    { success: true, tracking: '' },
    { success: true, tracking: 'a\nb' },
    { success: true, tracking: 'x'.repeat(101) },
    { success: 'false' },
    { telephone: 'x' },
    { tracking: 'ECO1', message: 'x' },
    { success: null, tracking: 'ECO1' },
    { success: false, error: 10_002, tracking: 'ECO1' },
    {},
    [],
    null,
  ])('takes %j for unclear', (entry) => {
    expect(verdictFor(entry)).toEqual({ kind: 'unclear' });
  });

  it('takes a reference the answer does not name for unclear', () => {
    expect(verdictOf({ results: { other: { success: false } } }, REFERENCE)).toEqual({ kind: 'unclear' });
    expect(verdictOf({ results: {} }, 'constructor')).toEqual({ kind: 'unclear' });
  });
});
