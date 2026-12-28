import { INVENTORY_ERROR_CODES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { messageKeyOf, STATUS_OF_CODE } from '../../api/error-mapping';
import ar from '../../api/i18n/ar.json';
import en from '../../api/i18n/en.json';

describe('inventory error messages', () => {
  it('has a status and a text in Arabic and in English for every code', () => {
    const codes = Object.values(INVENTORY_ERROR_CODES);
    const keys = codes.map((code) => messageKeyOf(code).replace('error.', '')).sort();

    expect([...STATUS_OF_CODE.keys()].sort()).toEqual([...codes].sort());
    expect(Object.keys(en.error).sort()).toEqual(keys);
    expect(Object.keys(ar.error).sort()).toEqual(keys);
  });
});
