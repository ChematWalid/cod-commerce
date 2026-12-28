import { ORDER_PLACEMENT_CODES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { CODE_OF_REFUSAL } from '../../infrastructure/merchant-orders.adapter';

describe('the placement refusals shared with other plugins', () => {
  it("are order-ops' own codes", () => {
    expect(ORDER_PLACEMENT_CODES).toEqual({
      INVALID_INPUT: C.INVALID_INPUT,
      OUT_OF_STOCK: C.ORDER_OUT_OF_STOCK,
      PACK_REFUSED: C.PACK_REFUSED,
      TOO_MANY_UNITS: C.TOO_MANY_UNITS,
      TOO_MANY_PRODUCTS: C.TOO_MANY_PRODUCTS,
      DELIVERY_UNAVAILABLE: C.DELIVERY_UNAVAILABLE,
      ORDER_CHANGED: C.ORDER_CHANGED,
      STORE_UNAVAILABLE: C.STORE_UNAVAILABLE,
      TOTAL_CHANGED: C.ORDER_TOTAL_CHANGED,
      KEY_REQUIRED: C.IDEMPOTENCY_KEY_REQUIRED,
      KEY_REUSED: C.IDEMPOTENCY_KEY_REUSED,
      CLAIM_UNFINISHED: C.IDEMPOTENCY_CLAIM_UNFINISHED,
    });
  });

  it('name every refusal a placement can answer', () => {
    expect(Object.values(ORDER_PLACEMENT_CODES)).toEqual(expect.arrayContaining(Object.values(CODE_OF_REFUSAL)));
  });
});
