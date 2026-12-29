import {
  type CarrierHeldView,
  type CompensationView,
  FINANCE_ERROR_CODES as C,
  isolateLtr,
  type RefundView,
} from '@cod/shared';
import type { Words } from './words';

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
  [C.IDEMPOTENCY_KEY_REUSED]: 'finance.code-idempotency-key-reused',
  [C.CONFLICT]: 'finance.code-conflict',
};

export const SHOWN_CODES: readonly string[] = Object.keys(CODE_MESSAGE_IDS);

const GENERIC_ERROR: Words = { id: 'finance.error-generic' };
const FORBIDDEN_STATUS = 403;
const TOO_MANY_STATUS = 429;

export const isForbidden = (error: unknown): boolean =>
  error instanceof FinanceApiError && error.status === FORBIDDEN_STATUS;

const NAMED_MESSAGE_IDS: Readonly<Record<string, string>> = {
  StoreSwitchedError: 'finance.error-store-switched',
  TimeoutError: 'finance.error-no-answer',
};

export function errorWordsOf(error: unknown): Words {
  if (error instanceof TypeError) return { id: 'finance.error-offline' };
  const named = error instanceof Error ? NAMED_MESSAGE_IDS[error.name] : undefined;
  if (named !== undefined) return { id: named };
  if (!(error instanceof FinanceApiError)) return GENERIC_ERROR;
  if (error.status === TOO_MANY_STATUS) return { id: 'finance.error-too-many' };
  if (isForbidden(error)) return { id: 'finance.error-forbidden' };
  const id = error.code === undefined ? undefined : CODE_MESSAGE_IDS[error.code];
  return id === undefined ? GENERIC_ERROR : { id };
}

const detailOf = (error: unknown, code: string, name: string): unknown =>
  error instanceof FinanceApiError && error.code === code ? error.details[name] : undefined;

export const heldNowOf = (error: unknown): CarrierHeldView | undefined =>
  detailOf(error, C.HELD_CHANGED, 'held') as CarrierHeldView | undefined;

export const refundNowOf = (error: unknown): RefundView | undefined =>
  detailOf(error, C.REFUND_CHANGED, 'refund') as RefundView | undefined;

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
