import {
  ACCEPTANCE_BLOCKS,
  ACCEPTANCE_ERROR_CODES,
  acceptanceBlockCodeOf,
  EXCHANGE_REASONS,
  exchangeErrorCodeOf,
  MOVE_CONFLICT_CODE,
  ORDER_COMMENT_LIMIT_CODE,
  ORDER_PLACEMENT_CODES,
  RETURN_ERROR_CODES,
} from '@cod/shared';
import { restStatusOf } from '@cod/plugin-order-ops';
import { describe, expect, it } from 'vitest';
import { messageKeyOf, STATUS_OF_CODE } from '../../api/error-mapping';
import ar from '../../api/i18n/ar.json';
import en from '../../api/i18n/en.json';

const CODES = [
  ...Object.values(RETURN_ERROR_CODES),
  ...Object.values(ACCEPTANCE_ERROR_CODES),
  ...ACCEPTANCE_BLOCKS.map(acceptanceBlockCodeOf),
  ...EXCHANGE_REASONS.map(exchangeErrorCodeOf),
];
const ORDER_OPS_CODES = [MOVE_CONFLICT_CODE, ORDER_COMMENT_LIMIT_CODE, ...Object.values(ORDER_PLACEMENT_CODES)];

describe('returns error messages', () => {
  it('reads every returns code in Arabic and in English', () => {
    // Act
    const keys = CODES.map((code) => messageKeyOf(code).replace('error.', '')).sort();

    // Assert
    expect(Object.keys(en.error).sort()).toEqual(keys);
    expect(Object.keys(ar.error).sort()).toEqual(keys);
  });

  it.each(ORDER_OPS_CODES)('answers %s with the status order-ops gives it', (code) => {
    expect(STATUS_OF_CODE.get(code)).toBe(restStatusOf({ code }));
  });

  it.each(EXCHANGE_REASONS)('tells staff in both languages what to do when an order is %s (R22)', (reason) => {
    // Arrange
    const key = messageKeyOf(exchangeErrorCodeOf(reason)).replace('error.', '') as keyof typeof en.error;
    const opensAReturn = ['no-parcel', 'carrier-unsupported', 'already-exchanged', 'parcel-unconfirmed'].includes(
      reason,
    );

    // Act
    const texts = [en.error[key], ar.error[key]];

    // Assert: the reason, then the way on
    for (const text of texts) expect(text.split('. ').length).toBeGreaterThan(1);
    expect([/open a return/i.test(texts[0] ?? ''), texts[1]?.includes('افتحوا مرتجعًا')]).toEqual([
      opensAReturn,
      opensAReturn,
    ]);
  });

  it('answers each code with a status of its own, order-ops’ refusals too', () => {
    expect([...STATUS_OF_CODE.keys()].sort()).toEqual([...CODES, ...ORDER_OPS_CODES].sort());
  });
});
