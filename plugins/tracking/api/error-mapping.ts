import { INTERNAL_MESSAGE, ServerFaultFilter } from '@cod/plugin-tenancy';
import { DomainError, MOVE_CONFLICT_CODE, TRACKING_ERROR_CODES as C } from '@cod/shared';
import { type ArgumentsHost, Catch, HttpStatus } from '@nestjs/common';
import { ReturnsContradictedError } from '../domain/errors';
import { type I18nError, type I18nRequest, Logger, parseContext } from '@vendure/core';

const LOG_CONTEXT = 'TrackingApi';

const STATUS_OF_CODE: ReadonlyMap<string, HttpStatus> = new Map([
  [C.INVALID_INPUT, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.NOT_MANUAL_CARRIER, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.PARCEL_FINISHED, HttpStatus.CONFLICT],
  [C.ORDER_NOT_CLOSABLE, HttpStatus.CONFLICT],
  [C.PARCEL_BUSY, HttpStatus.CONFLICT],
  [C.ORDER_MARKED_DELIVERED, HttpStatus.CONFLICT],
  [C.ORDER_NOT_SHIPPED, HttpStatus.CONFLICT],
  [C.LOST_DATE_INVALID, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.END_CHANGED, HttpStatus.CONFLICT],
  [C.END_IS_THE_CARRIERS, HttpStatus.CONFLICT],
  [C.CORRECTION_REASON_REQUIRED, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.RETURNS_CONTRADICTED, HttpStatus.CONFLICT],
  [C.BATCH_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.LABEL_STATUS_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.LABEL_STATUS_UNUSABLE, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.CARRIER_LABEL_UNAVAILABLE, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.LABELS_BUSY, HttpStatus.TOO_MANY_REQUESTS],
  [MOVE_CONFLICT_CODE, HttpStatus.CONFLICT],
  // The deliveries export refuses with order-ops' codes, answered as `POST /orders/export` answers them.
  ['order-ops.list-store-refused', HttpStatus.FORBIDDEN],
  ['order-ops.list-cursor-invalid', HttpStatus.BAD_REQUEST],
  ['order-ops.list-filter-invalid', HttpStatus.BAD_REQUEST],
  ['order-ops.export-too-many-rows', HttpStatus.UNPROCESSABLE_ENTITY],
]);

/** The `api/i18n` key of a code. i18next reads dots as nesting, so the dot becomes a dash. */
export const messageKeyOf = (code: string): string => `error.${code.replace('.', '-')}`;

/** Tracking's one REST error mapping (§3a.8): the status, the stable code and the translated message. */
@Catch()
export class TrackingRestErrorFilter extends ServerFaultFilter {
  override catch(error: Error, host: ArgumentsHost): I18nError | undefined {
    if (!(error instanceof DomainError)) return super.catch(error, host);
    const { req, res } = parseContext(host);
    const { code } = error;
    const status = STATUS_OF_CODE.get(code) ?? HttpStatus.INTERNAL_SERVER_ERROR;
    const internal = status === HttpStatus.INTERNAL_SERVER_ERROR;
    if (internal) Logger.error(`Domain error with no REST status: ${code}`, LOG_CONTEXT);
    res.status(status).json({
      statusCode: status,
      code,
      message: internal ? INTERNAL_MESSAGE : ((req as Partial<I18nRequest>).t?.(messageKeyOf(code)) ?? code),
      ...(error instanceof ReturnsContradictedError ? { returns: error.returns, mayReverse: error.mayReverse } : {}),
    });
    return undefined;
  }
}
