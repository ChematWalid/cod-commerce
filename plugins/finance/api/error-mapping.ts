import { INTERNAL_MESSAGE, ServerFaultFilter } from '@cod/plugin-tenancy';
import { DomainError, FINANCE_ERROR_CODES as C } from '@cod/shared';
import { type ArgumentsHost, Catch, HttpStatus } from '@nestjs/common';
import { type I18nError, type I18nRequest, Logger, parseContext } from '@vendure/core';
import { MoreThanOwedError } from '../domain/dues/due-errors';
import { DetailedError } from '../domain/errors';

const LOG_CONTEXT = 'FinanceApi';

export const STATUS_OF_CODE: ReadonlyMap<string, HttpStatus> = new Map<string, HttpStatus>([
  [C.INVALID_INPUT, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.INVALID_AMOUNT, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.CURRENCY_MISMATCH, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.SAME_WALLET, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.WALLET_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.WALLET_ARCHIVED, HttpStatus.CONFLICT],
  [C.WALLET_IS_DEFAULT, HttpStatus.CONFLICT],
  [C.WALLET_NOT_EMPTY, HttpStatus.CONFLICT],
  [C.WALLET_IN_USE, HttpStatus.CONFLICT],
  [C.WALLET_LIMIT_REACHED, HttpStatus.CONFLICT],
  [C.BALANCE_CHANGED, HttpStatus.CONFLICT],
  [C.CARRIER_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.CHARGE_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.CHARGE_ABOVE_OPEN, HttpStatus.CONFLICT],
  [C.CHARGE_NOT_A_PAYMENT, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.CHARGE_NOT_A_FEE, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.CHARGE_OF_LOST_PARCEL, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.CHARGE_ALREADY_UNDONE, HttpStatus.CONFLICT],
  [C.CHARGE_PAYOUT_UNDONE, HttpStatus.CONFLICT],
  [C.CHARGE_ABOVE_PAYOUT, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.HELD_CHANGED, HttpStatus.CONFLICT],
  [C.PARCEL_END_UNKNOWN, HttpStatus.CONFLICT],
  [C.CHARGES_OUT_OF_RANGE, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.DIFFERENCE_UNEXPLAINED, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.WRITE_OFF_NOTE_REQUIRED, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.WRITE_OFF_NOT_ALLOWED, HttpStatus.FORBIDDEN],
  [C.NOTHING_TO_COLLECT, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.OPENING_BALANCE_AFTER_MONEY, HttpStatus.CONFLICT],
  [C.OPENING_BALANCE_RECORDED, HttpStatus.CONFLICT],
  [C.COLLECTION_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.COLLECTION_ALREADY_UNDONE, HttpStatus.CONFLICT],
  [C.REFUND_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.REFUND_PAYMENT_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.MORE_THAN_OWED, HttpStatus.CONFLICT],
  [C.CORRECTION_ABOVE_PAYMENT, HttpStatus.CONFLICT],
  [C.REFUND_ABOVE_PROPOSAL, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.REFUND_CHANGED, HttpStatus.CONFLICT],
  [C.REFUND_BELOW_PAID, HttpStatus.CONFLICT],
  [C.DATE_IN_FUTURE, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.COMPENSATION_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.COMPENSATION_ENTRY_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.COMPENSATION_CHANGED, HttpStatus.CONFLICT],
  [C.COMPENSATION_NOTE_REQUIRED, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.COMPENSATION_REVERSED, HttpStatus.CONFLICT],
  [C.COMPENSATION_NOT_REVERSED, HttpStatus.CONFLICT],
  [C.MORE_THAN_TO_ANSWER, HttpStatus.CONFLICT],
  [C.COMPENSATION_ANSWERED, HttpStatus.CONFLICT],
  [C.CORRECTION_ABOVE_ENTRY, HttpStatus.CONFLICT],
  [C.STORE_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.PRODUCT_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.RANGE_TOO_LARGE, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.PRODUCT_OF_ANOTHER_STORE, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.EXPENSE_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.EXPENSE_ENTRY_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.OWN_SALARY, HttpStatus.FORBIDDEN],
  [C.EXPENSE_START_TOO_OLD, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.EXPENSE_DAY_OUT_OF_RANGE, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.EXPENSE_STOP_IN_PAST, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.EXPENSE_ENDED, HttpStatus.CONFLICT],
  [C.AD_SPEND_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.AD_SPEND_TOO_OLD, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.AD_NOT_OF_PRODUCT, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.RATE_MISSING, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.IDEMPOTENCY_KEY_REUSED, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.CONFLICT, HttpStatus.CONFLICT],
]);

export const messageKeyOf = (code: string): string => `error.${code.replace('.', '-')}`;

const variablesOf = (error: DomainError): Readonly<Record<string, number>> =>
  error instanceof MoreThanOwedError ? { given: error.details.refund.heldElsewhere } : {};

@Catch()
export class FinanceRestErrorFilter extends ServerFaultFilter {
  override catch(error: Error, host: ArgumentsHost): I18nError | undefined {
    if (!(error instanceof DomainError)) return super.catch(error, host);
    const { req, res } = parseContext(host);
    const { code } = error;
    const status = STATUS_OF_CODE.get(code);
    if (status === undefined) Logger.error(`Domain error with no REST status: ${code}`, LOG_CONTEXT);
    const statusCode = status ?? HttpStatus.INTERNAL_SERVER_ERROR;
    const translate = (req as Partial<I18nRequest>).t;
    const message =
      status === undefined ? INTERNAL_MESSAGE : (translate?.(messageKeyOf(code), variablesOf(error)) ?? code);
    const details = error instanceof DetailedError ? error.details : {};
    res.status(statusCode).json({ ...details, statusCode, code, message });
    return undefined;
  }
}
