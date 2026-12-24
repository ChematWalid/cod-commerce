import {
  DomainError,
  MOVE_CONFLICT_CODE,
  ORDER_COMMENT_LIMIT_CODE,
  ORDER_NOT_FOUND_CODE,
  RETURN_ERROR_CODES as C,
} from '@cod/shared';
import { type ArgumentsHost, Catch, type ExceptionFilter, HttpStatus } from '@nestjs/common';
import { type I18nRequest, Logger, parseContext } from '@vendure/core';

const LOG_CONTEXT = 'ReturnsApi';
/** What a client reads for a fault of the server: never SQL, an entity name or a stack. */
const INTERNAL_MESSAGE = 'The request could not be completed';

/** The status of every code the returns routes answer, order-ops' own as `plugins/order-ops/api/error-mapping.ts` has them. */
export const STATUS_OF_CODE: ReadonlyMap<string, HttpStatus> = new Map([
  [C.INVALID_INPUT, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.NOT_RETURNED, HttpStatus.CONFLICT],
  [C.NOTHING_WAITING, HttpStatus.CONFLICT],
  [C.ALREADY_PROCESSED, HttpStatus.CONFLICT],
  [C.QUANTITY_INVALID, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.NOT_DELIVERED, HttpStatus.CONFLICT],
  [C.IN_PROGRESS, HttpStatus.CONFLICT],
  [C.UNITS_EXCEEDED, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.NOT_CANCELLABLE, HttpStatus.CONFLICT],
  [C.INTERNAL, HttpStatus.INTERNAL_SERVER_ERROR],
  [MOVE_CONFLICT_CODE, HttpStatus.CONFLICT],
  [ORDER_COMMENT_LIMIT_CODE, HttpStatus.UNPROCESSABLE_ENTITY],
  [ORDER_NOT_FOUND_CODE, HttpStatus.NOT_FOUND],
]);

/** The `api/i18n` key of a code. i18next reads dots as nesting, so the dot becomes a dash. */
export const messageKeyOf = (code: string): string => `error.${code.replace('.', '-')}`;

/** Returns' one REST error mapping (§3a.8): the status, the stable code and the translated message. */
@Catch(DomainError)
export class ReturnsRestErrorFilter implements ExceptionFilter<DomainError> {
  catch(error: DomainError, host: ArgumentsHost): void {
    const { req, res } = parseContext(host);
    const { code } = error;
    const status = STATUS_OF_CODE.get(code) ?? HttpStatus.INTERNAL_SERVER_ERROR;
    const internal = status === HttpStatus.INTERNAL_SERVER_ERROR;
    if (internal) Logger.error(`Domain error with no REST status: ${code}`, LOG_CONTEXT);
    res.status(status).json({
      statusCode: status,
      code,
      message: internal ? INTERNAL_MESSAGE : ((req as Partial<I18nRequest>).t?.(messageKeyOf(code)) ?? code),
    });
  }
}
