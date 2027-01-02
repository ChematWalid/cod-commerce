import {
  type CarrierHeldView,
  type CompensationView,
  FINANCE_ERROR_CODES as C,
  isolateLtr,
  isolateName,
  type RefundView,
  type RequestFailure,
  requestFailureOf,
  type Words,
} from '@cod/shared';

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null;

export class FinanceApiError extends Error {
  readonly details: Readonly<Record<string, unknown>>;

  constructor(
    readonly status: number,
    readonly code: string | undefined,
    body?: unknown,
  ) {
    super(`The finance API answered ${String(status)}`);
    this.name = 'FinanceApiError';
    this.details = isRecord(body) ? body : {};
  }
}

const CODE_MESSAGE_IDS: Readonly<Record<string, string>> = {
  [C.INVALID_INPUT]: 'finance.code-invalid-input',
  [C.INVALID_AMOUNT]: 'finance.code-invalid-amount',
  [C.CURRENCY_MISMATCH]: 'finance.code-currency-mismatch',
  [C.SAME_WALLET]: 'finance.code-same-wallet',
  [C.WALLET_NOT_FOUND]: 'finance.code-wallet-not-found',
  [C.WALLET_ARCHIVED]: 'finance.code-wallet-archived',
  [C.WALLET_IS_DEFAULT]: 'finance.code-wallet-is-default',
  [C.WALLET_NOT_EMPTY]: 'finance.code-wallet-not-empty',
  [C.WALLET_IN_USE]: 'finance.code-wallet-in-use',
  [C.WALLET_LIMIT_REACHED]: 'finance.code-wallet-limit-reached',
  [C.CARRIER_NOT_FOUND]: 'finance.code-carrier-not-found',
  [C.CHARGE_NOT_FOUND]: 'finance.code-charge-not-found',
  [C.CHARGE_ABOVE_OPEN]: 'finance.code-charge-above-open',
  [C.CHARGE_NOT_A_PAYMENT]: 'finance.code-charge-not-a-payment',
  [C.CHARGE_NOT_A_FEE]: 'finance.code-charge-not-a-fee',
  [C.CHARGE_OF_LOST_PARCEL]: 'finance.code-charge-of-lost-parcel',
  [C.CHARGE_ALREADY_UNDONE]: 'finance.code-charge-already-undone',
  [C.CHARGE_PAYOUT_UNDONE]: 'finance.code-charge-payout-undone',
  [C.CHARGE_ABOVE_PAYOUT]: 'finance.code-charge-above-payout',
  [C.HELD_CHANGED]: 'finance.code-held-changed',
  [C.PARCEL_END_UNKNOWN]: 'finance.code-parcel-end-unknown',
  [C.CHARGES_OUT_OF_RANGE]: 'finance.code-charges-out-of-range',
  [C.DIFFERENCE_UNEXPLAINED]: 'finance.code-difference-unexplained',
  [C.WRITE_OFF_NOTE_REQUIRED]: 'finance.code-write-off-note-required',
  [C.WRITE_OFF_NOT_ALLOWED]: 'finance.code-write-off-not-allowed',
  [C.NOTHING_TO_COLLECT]: 'finance.code-nothing-to-collect',
  [C.OPENING_BALANCE_RECORDED]: 'finance.code-opening-balance-recorded',
  [C.COLLECTION_NOT_FOUND]: 'finance.code-collection-not-found',
  [C.COLLECTION_ALREADY_UNDONE]: 'finance.code-collection-already-undone',
  [C.REFUND_NOT_FOUND]: 'finance.code-refund-not-found',
  [C.REFUND_PAYMENT_NOT_FOUND]: 'finance.code-refund-payment-not-found',
  [C.MORE_THAN_OWED]: 'finance.code-more-than-owed',
  [C.CORRECTION_ABOVE_PAYMENT]: 'finance.code-correction-above-payment',
  [C.REFUND_ABOVE_PROPOSAL]: 'finance.code-refund-above-proposal',
  [C.REFUND_CHANGED]: 'finance.code-refund-changed',
  [C.REFUND_BELOW_PAID]: 'finance.code-refund-below-paid',
  [C.DATE_IN_FUTURE]: 'finance.code-date-in-future',
  [C.COMPENSATION_NOT_FOUND]: 'finance.code-compensation-not-found',
  [C.COMPENSATION_ENTRY_NOT_FOUND]: 'finance.code-compensation-entry-not-found',
  [C.COMPENSATION_CHANGED]: 'finance.code-compensation-changed',
  [C.COMPENSATION_NOTE_REQUIRED]: 'finance.code-compensation-note-required',
  [C.COMPENSATION_REVERSED]: 'finance.code-compensation-reversed',
  [C.COMPENSATION_NOT_REVERSED]: 'finance.code-compensation-not-reversed',
  [C.MORE_THAN_TO_ANSWER]: 'finance.code-more-than-to-answer',
  [C.COMPENSATION_ANSWERED]: 'finance.code-compensation-answered',
  [C.CORRECTION_ABOVE_ENTRY]: 'finance.code-correction-above-entry',
  [C.STORE_NOT_FOUND]: 'finance.code-store-not-found',
  [C.PRODUCT_NOT_FOUND]: 'finance.code-product-not-found',
  [C.PRODUCT_OF_ANOTHER_STORE]: 'finance.code-product-of-another-store',
  [C.EXPENSE_NOT_FOUND]: 'finance.code-expense-not-found',
  [C.EXPENSE_ENTRY_NOT_FOUND]: 'finance.code-expense-entry-not-found',
  [C.OWN_SALARY]: 'finance.code-own-salary',
  [C.EXPENSE_START_TOO_OLD]: 'finance.code-expense-start-too-old',
  [C.EXPENSE_DAY_OUT_OF_RANGE]: 'finance.code-expense-day-out-of-range',
  [C.EXPENSE_STOP_IN_PAST]: 'finance.code-expense-stop-in-past',
  [C.EXPENSE_ENDED]: 'finance.code-expense-ended',
  [C.AD_SPEND_NOT_FOUND]: 'finance.code-ad-spend-not-found',
  [C.AD_NOT_OF_PRODUCT]: 'finance.code-ad-not-of-product',
  [C.RATE_MISSING]: 'finance.code-rate-missing',
  [C.IDEMPOTENCY_KEY_REUSED]: 'finance.code-idempotency-key-reused',
  [C.CONFLICT]: 'finance.code-conflict',
};

export const SHOWN_CODES: readonly string[] = Object.keys(CODE_MESSAGE_IDS);

const GENERIC_ERROR: Words = { id: 'finance.error-generic' };
const FAILURE_MESSAGE_IDS: Readonly<Record<RequestFailure, string>> = {
  offline: 'finance.error-offline',
  'no-answer': 'finance.error-no-answer',
  'store-switched': 'finance.error-store-switched',
  'too-many': 'finance.error-too-many',
  forbidden: 'finance.error-forbidden',
};

export const isForbidden = (error: unknown): boolean => requestFailureOf(error) === 'forbidden';

export function errorWordsOf(error: unknown): Words {
  const code = error instanceof FinanceApiError ? error.code : undefined;
  const id = code === undefined ? undefined : CODE_MESSAGE_IDS[code];
  if (id !== undefined) return { id };
  const failure = requestFailureOf(error);
  return failure === undefined ? GENERIC_ERROR : { id: FAILURE_MESSAGE_IDS[failure] };
}

const detailOf = (error: unknown, code: string, name: string): unknown =>
  error instanceof FinanceApiError && error.code === code ? error.details[name] : undefined;

export const heldNowOf = (error: unknown): CarrierHeldView | undefined =>
  detailOf(error, C.HELD_CHANGED, 'held') as CarrierHeldView | undefined;

export interface Failure {
  readonly of: 'save' | 'figures';
  readonly error: unknown;
}

const isTold = (error: unknown): boolean => error === null || heldNowOf(error) !== undefined;

export function failureOf(saveError: unknown, figuresError: unknown): Failure | null {
  if (!isTold(saveError)) return { of: 'save', error: saveError };
  return isTold(figuresError) ? null : { of: 'figures', error: figuresError };
}

const refundRefusedIn = (error: unknown): RefundView | undefined =>
  detailOf(error, C.MORE_THAN_OWED, 'refund') as RefundView | undefined;

export const refundNowOf = (error: unknown): RefundView | undefined =>
  (detailOf(error, C.REFUND_CHANGED, 'refund') as RefundView | undefined) ?? refundRefusedIn(error);

export function givenElsewhereWordsOf(error: unknown, money: (amount: number) => string): Words | undefined {
  const { heldElsewhere = 0 } = refundRefusedIn(error) ?? {};
  return heldElsewhere === 0
    ? undefined
    : { id: 'finance.code-given-elsewhere', values: { amount: money(heldElsewhere) } };
}

export function archivedWalletWordsOf(error: unknown): Words | undefined {
  const wallet = detailOf(error, C.WALLET_ARCHIVED, 'wallet') as { readonly name?: string } | undefined;
  return wallet?.name === undefined
    ? undefined
    : { id: 'finance.code-archived-wallet-named', values: { name: isolateName(wallet.name) } };
}

export const compensationNowOf = (error: unknown): CompensationView | undefined =>
  detailOf(error, C.COMPENSATION_CHANGED, 'compensation') as CompensationView | undefined;

export interface UnknownEndOrder {
  readonly id: string;
  readonly orderNumber: string | null;
}

export const unknownEndsOf = (error: unknown): readonly UnknownEndOrder[] =>
  (detailOf(error, C.PARCEL_END_UNKNOWN, 'orders') as readonly UnknownEndOrder[] | undefined) ?? [];

export const orderNumbersOf = (orders: readonly UnknownEndOrder[], separator: string): string =>
  orders.map(({ id, orderNumber }) => isolateLtr(orderNumber ?? id)).join(separator);
