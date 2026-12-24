import { PARCEL_ACTION_ERROR_CODES, TRACKING_ACTION_CODES, TRACKING_ERROR_CODES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { messageKeyOf } from '../../api/error-mapping';
import ar from '../../api/i18n/ar.json';
import en from '../../api/i18n/en.json';

describe('tracking error messages', () => {
  it('reads every tracking code in Arabic and in English', () => {
    const codes = [TRACKING_ERROR_CODES, TRACKING_ACTION_CODES, PARCEL_ACTION_ERROR_CODES].flatMap(Object.values);
    const keys = codes
      .filter((code: string) => code.startsWith('tracking.'))
      .map((code: string) => messageKeyOf(code).replace('error.', ''));

    expect(Object.keys(en.error).sort()).toEqual([...keys].sort());
    expect(Object.keys(ar.error).sort()).toEqual([...keys].sort());
  });
});
