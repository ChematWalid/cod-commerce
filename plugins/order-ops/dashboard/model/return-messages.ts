import {
  ACCEPTANCE_BLOCKS,
  ACCEPTANCE_ERROR_CODES as A,
  type AcceptanceBlock,
  acceptanceBlockCodeOf,
  EXCHANGE_REASONS,
  exchangeErrorCodeOf,
  type ExchangeReason,
  RETURN_ERROR_CODES as C,
} from '@cod/shared';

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

export const ACCEPTANCE_FORBIDDEN_MESSAGE_ID = 'order-ops.acceptance-not-allowed';

export const ACCEPTANCE_BLOCK_MESSAGE_IDS: Readonly<Record<AcceptanceBlock, string>> = {
  'not-delivered': 'order-ops.acceptance-not-delivered',
  'parcel-travelling': 'order-ops.acceptance-parcel-travelling',
  'in-progress': 'order-ops.acceptance-in-progress',
  exchanged: 'order-ops.acceptance-exchanged',
  collected: 'order-ops.acceptance-collected',
  'not-now': 'order-ops.acceptance-not-now',
};

/** The sentence of each code of the returns routes that the order pages can meet. */
export const RETURN_CODE_MESSAGE_IDS: Readonly<Record<string, string>> = {
  [C.INVALID_INPUT]: 'order-ops.returns-invalid-input',
  [C.NOT_FOUND]: 'order-ops.returns-not-found',
  [C.NOT_DELIVERED]: 'order-ops.returns-not-delivered',
  [C.IN_PROGRESS]: 'order-ops.returns-in-progress',
  [C.UNITS_EXCEEDED]: 'order-ops.returns-units-exceeded',
  [C.PACK_PRODUCT_REQUIRED]: 'order-ops.returns-pack-product-required',
  [A.FORBIDDEN]: ACCEPTANCE_FORBIDDEN_MESSAGE_ID,
  [A.EVERYTHING]: 'order-ops.acceptance-everything',
  [A.NOTHING]: 'order-ops.acceptance-wait-nothing',
  [A.UNITS]: 'order-ops.acceptance-units',
  [A.CASH]: 'order-ops.acceptance-cash-refused',
  [A.REASON]: 'order-ops.acceptance-wait-reason',
  [A.CHANGED]: 'order-ops.acceptance-changed',
  [A.CONTRADICTED]: 'order-ops.undo-returns',
  ...Object.fromEntries(
    ACCEPTANCE_BLOCKS.map((block) => [acceptanceBlockCodeOf(block), ACCEPTANCE_BLOCK_MESSAGE_IDS[block]]),
  ),
  ...Object.fromEntries(
    EXCHANGE_REASONS.map((reason) => [exchangeErrorCodeOf(reason), EXCHANGE_REASON_MESSAGE_IDS[reason]]),
  ),
};
