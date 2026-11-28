import { LanguageCode, PaymentMethodEligibilityChecker } from '@vendure/core';
import { COD_PAYMENT_ELIGIBILITY_CODE } from '../../domain/constants';
import { isIntakeContext } from './intake-context';

/**
 * The COD payment method is eligible only on the intake transaction's context (ADR 0009 §12): a Shop or Admin
 * `addPaymentToOrder` would place a COD order around the quote, replay and spam checks, so it is refused.
 */
export const codPaymentEligibility = new PaymentMethodEligibilityChecker({
  code: COD_PAYMENT_ELIGIBILITY_CODE,
  description: [{ languageCode: LanguageCode.en, value: 'Only orders taken by the COD intake' }],
  args: {},
  check: (ctx) => isIntakeContext(ctx),
});
