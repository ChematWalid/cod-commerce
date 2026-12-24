import { ORDER_PLACEMENT_CODES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';

describe('the placement refusals shared with other plugins', () => {
  it("are order-ops' own codes", () => {
    expect(ORDER_PLACEMENT_CODES).toEqual({
      OUT_OF_STOCK: C.ORDER_OUT_OF_STOCK,
      DELIVERY_UNAVAILABLE: C.DELIVERY_UNAVAILABLE,
      ORDER_CHANGED: C.ORDER_CHANGED,
      STORE_UNAVAILABLE: C.STORE_UNAVAILABLE,
      TOTAL_CHANGED: C.ORDER_TOTAL_CHANGED,
      KEY_REQUIRED: C.IDEMPOTENCY_KEY_REQUIRED,
      KEY_REUSED: C.IDEMPOTENCY_KEY_REUSED,
      CLAIM_UNFINISHED: C.IDEMPOTENCY_CLAIM_UNFINISHED,
    });
  });
});
