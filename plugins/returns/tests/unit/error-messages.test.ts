import { MOVE_CONFLICT_CODE, ORDER_COMMENT_LIMIT_CODE, ORDER_NOT_FOUND_CODE, RETURN_ERROR_CODES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { messageKeyOf, STATUS_OF_CODE } from '../../api/error-mapping';
import ar from '../../api/i18n/ar.json';
import en from '../../api/i18n/en.json';

const CODES = Object.values(RETURN_ERROR_CODES);
const ORDER_OPS_CODES = [MOVE_CONFLICT_CODE, ORDER_COMMENT_LIMIT_CODE, ORDER_NOT_FOUND_CODE];

describe('returns error messages', () => {
  it('reads every returns code in Arabic and in English', () => {
    // Act
    const keys = CODES.map((code) => messageKeyOf(code).replace('error.', '')).sort();

    // Assert
    expect(Object.keys(en.error).sort()).toEqual(keys);
    expect(Object.keys(ar.error).sort()).toEqual(keys);
  });

  it('answers each code with a status of its own, order-ops’ refusals too', () => {
    expect([...STATUS_OF_CODE.keys()].sort()).toEqual([...CODES, ...ORDER_OPS_CODES].sort());
  });
});
