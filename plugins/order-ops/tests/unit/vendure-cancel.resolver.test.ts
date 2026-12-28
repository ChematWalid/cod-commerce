import { describe, expect, it } from 'vitest';
import ar from '../../api/i18n/ar.json';
import en from '../../api/i18n/en.json';
import { VendureCancelResolver } from '../../api/vendure-cancel.resolver';
import { ORDER_OPS_ERROR_CODES } from '../../domain/constants';

const MESSAGE_KEY = 'order-ops-vendure-cancel-refused';

describe("Vendure's own order cancel", () => {
  it('is refused with a message and a stable code', () => {
    expect(() => new VendureCancelResolver().cancelOrder()).toThrow(
      expect.objectContaining({
        message: `error.${MESSAGE_KEY}`,
        extensions: { code: ORDER_OPS_ERROR_CODES.VENDURE_CANCEL_REFUSED },
      }),
    );
  });

  it('is refused in words that name our own cancel, in both languages', () => {
    expect(en.error[MESSAGE_KEY]).toContain('Cancel order');
    expect(ar.error[MESSAGE_KEY]).toContain('إلغاء الطلب');
  });
});
