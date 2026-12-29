import { EXCHANGE_REASONS, exchangeErrorCodeOf, type ExchangeReason, RETURN_ERROR_CODES as C } from '@cod/shared';

/** Why an order cannot be exchanged, each saying what to do instead: the menu, the form and a refused POST read them. */
export const EXCHANGE_REASON_MESSAGE_IDS: Readonly<Record<ExchangeReason, string>> = {
  'not-delivered': 'order-ops.exchange-reason-not-delivered',
  'no-parcel': 'order-ops.exchange-reason-no-parcel',
  'carrier-unsupported': 'order-ops.exchange-reason-carrier-unsupported',
  'already-exchanged': 'order-ops.exchange-reason-already-exchanged',
  'in-progress': 'order-ops.exchange-reason-in-progress',
  'parcel-unconfirmed': 'order-ops.exchange-reason-parcel-unconfirmed',
  'nothing-left': 'order-ops.exchange-reason-nothing-left',
};

/** The sentence of each code of the returns routes that the order pages can meet. */
export const RETURN_CODE_MESSAGE_IDS: Readonly<Record<string, string>> = {
  [C.INVALID_INPUT]: 'order-ops.returns-invalid-input',
  [C.NOT_FOUND]: 'order-ops.returns-not-found',
  [C.NOT_DELIVERED]: 'order-ops.returns-not-delivered',
  [C.IN_PROGRESS]: 'order-ops.returns-in-progress',
  [C.UNITS_EXCEEDED]: 'order-ops.returns-units-exceeded',
  [C.PACK_PRODUCT_REQUIRED]: 'order-ops.returns-pack-product-required',
  ...Object.fromEntries(
    EXCHANGE_REASONS.map((reason) => [exchangeErrorCodeOf(reason), EXCHANGE_REASON_MESSAGE_IDS[reason]]),
  ),
};
