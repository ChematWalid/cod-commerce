import { describe, expect, it } from 'vitest';
import { carrierChoicesOf, carrierFieldView, carrierIdOf, NO_CARRIER } from '../dashboard/model/default-carrier';

describe('default carrier select', () => {
  it('offers no carrier first, then every account by name', () => {
    expect(carrierChoicesOf([{ id: '7', name: 'Ali' }], 'None')).toEqual([
      { value: NO_CARRIER, label: 'None' },
      { value: '7', label: 'Ali' },
    ]);
  });

  it('hides the field without the key, and tells loading from a failed read', () => {
    expect(carrierFieldView(false, { data: [], isError: false }).kind).toBe('hidden');
    expect(carrierFieldView(true, { data: undefined, isError: false }).kind).toBe('loading');
    expect(carrierFieldView(true, { data: undefined, isError: true }).kind).toBe('failed');
    expect(carrierFieldView(true, { data: [], isError: false }).kind).toBe('choose');
  });

  it('leaves out an account no parcel can be sent with yet', () => {
    const data = [
      { id: '7', name: 'Ali' },
      { id: '8', name: 'Soon', connectOnly: true as const },
    ];

    expect(carrierFieldView(true, { data, isError: false })).toEqual({ kind: 'choose', options: [data[0]] });
  });

  it('reads the no carrier choice as null', () => {
    expect(carrierIdOf(NO_CARRIER)).toBeNull();
    expect(carrierIdOf('7')).toBe('7');
  });
});
