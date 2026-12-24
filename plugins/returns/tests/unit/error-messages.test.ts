import {
  EXCHANGE_REASONS,
  exchangeErrorCodeOf,
  MOVE_CONFLICT_CODE,
  ORDER_COMMENT_LIMIT_CODE,
  ORDER_NOT_FOUND_CODE,
  ORDER_PLACEMENT_CODES,
  RETURN_ERROR_CODES,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { messageKeyOf, STATUS_OF_CODE } from '../../api/error-mapping';
import ar from '../../api/i18n/ar.json';
import en from '../../api/i18n/en.json';

const CODES = [...Object.values(RETURN_ERROR_CODES), ...EXCHANGE_REASONS.map(exchangeErrorCodeOf)];
const ORDER_OPS_CODES = [
  MOVE_CONFLICT_CODE,
  ORDER_COMMENT_LIMIT_CODE,
  ORDER_NOT_FOUND_CODE,
  ...Object.values(ORDER_PLACEMENT_CODES),
];

describe('returns error messages', () => {
  it('reads every returns code in Arabic and in English', () => {
    // Act
    const keys = CODES.map((code) => messageKeyOf(code).replace('error.', '')).sort();

    // Assert
    expect(Object.keys(en.error).sort()).toEqual(keys);
    expect(Object.keys(ar.error).sort()).toEqual(keys);
  });

  it.each(EXCHANGE_REASONS)('tells staff in both languages what to do when an order is %s (R22)', (reason) => {
    // Arrange
    const key = messageKeyOf(exchangeErrorCodeOf(reason)).replace('error.', '') as keyof typeof en.error;
    const cannotBeWaitedOut = ['no-parcel', 'carrier-unsupported'].includes(reason);

    // Act
    const texts = [en.error[key], ar.error[key]];

    // Assert: the reason, then the way on
    for (const text of texts) expect(text.split('. ').length).toBeGreaterThan(1);
    expect([texts[0]?.includes('Open a return'), texts[1]?.includes('افتحوا مرتجعًا')]).toEqual([
      cannotBeWaitedOut,
      cannotBeWaitedOut,
    ]);
  });

  it('answers each code with a status of its own, order-ops’ refusals too', () => {
    expect([...STATUS_OF_CODE.keys()].sort()).toEqual([...CODES, ...ORDER_OPS_CODES].sort());
  });
});
