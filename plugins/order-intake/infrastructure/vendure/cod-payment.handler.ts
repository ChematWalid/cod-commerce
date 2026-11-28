import { LanguageCode, PaymentMethodHandler } from '@vendure/core';
import { COD_PAYMENT_HANDLER_CODE } from '../../domain/constants';

/**
 * Cash on delivery (ADR 0009): nothing is charged online, so a payment is authorized for the order's amount at once
 * and settled or cancelled without a gateway call; the money is collected at the door.
 */
export const codPaymentHandler = new PaymentMethodHandler({
  code: COD_PAYMENT_HANDLER_CODE,
  description: [{ languageCode: LanguageCode.en, value: 'Cash on delivery' }],
  args: {},
  createPayment: (_ctx, _order, amount) => ({ amount, state: 'Authorized' as const }),
  settlePayment: () => ({ success: true }),
  cancelPayment: () => ({ success: true }),
});
