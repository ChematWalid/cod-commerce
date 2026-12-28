import { INTERNAL_MESSAGE, ServerFaultFilter } from '@cod/plugin-tenancy';
import { DomainError, FINANCE_ERROR_CODES as C } from '@cod/shared';
import { type ArgumentsHost, Catch, HttpStatus } from '@nestjs/common';
import { type I18nError, type I18nRequest, Logger, parseContext } from '@vendure/core';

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
  [C.CARRIER_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.CHARGE_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.CHARGE_ABOVE_OPEN, HttpStatus.CONFLICT],
  [C.CHARGE_NOT_A_PAYMENT, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.CHARGE_NOT_A_FEE, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.CHARGE_ALREADY_UNDONE, HttpStatus.CONFLICT],
  [C.IDEMPOTENCY_KEY_REUSED, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.CONFLICT, HttpStatus.CONFLICT],
]);

export const messageKeyOf = (code: string): string => `error.${code.replace('.', '-')}`;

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
    const message = status === undefined ? INTERNAL_MESSAGE : (translate?.(messageKeyOf(code)) ?? code);
    res.status(statusCode).json({ statusCode, code, message });
    return undefined;
  }
}
