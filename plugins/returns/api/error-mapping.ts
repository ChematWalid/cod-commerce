import { INTERNAL_MESSAGE, ServerFaultFilter } from '@cod/plugin-tenancy';
import {
  ACCEPTANCE_ERROR_CODES as A,
  ACCEPTANCE_BLOCKS,
  acceptanceBlockCodeOf,
  DomainError,
  EXCHANGE_REASONS,
  exchangeErrorCodeOf,
  orderSizeLimitOf,
  MOVE_CONFLICT_CODE,
  ORDER_COMMENT_LIMIT_CODE,
  ORDER_NOT_FOUND_CODE,
  ORDER_PLACEMENT_CODES as PLACEMENT,
  RETURN_ERROR_CODES as C,
} from '@cod/shared';
import { type ArgumentsHost, Catch, HttpStatus } from '@nestjs/common';
import { type I18nError, type I18nRequest, Logger, parseContext } from '@vendure/core';
import { AcceptanceContradictedError } from '../domain/errors';

const LOG_CONTEXT = 'ReturnsApi';

/** The status of every code the returns routes answer, order-ops' own as `plugins/order-ops/api/error-mapping.ts` has them. */
export const STATUS_OF_CODE: ReadonlyMap<string, HttpStatus> = new Map<string, HttpStatus>([
  [C.INVALID_INPUT, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.NOT_RETURNED, HttpStatus.CONFLICT],
  [C.NOTHING_WAITING, HttpStatus.CONFLICT],
  [C.ALREADY_PROCESSED, HttpStatus.CONFLICT],
  [C.QUANTITY_INVALID, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.NOT_DELIVERED, HttpStatus.CONFLICT],
  [C.IN_PROGRESS, HttpStatus.CONFLICT],
  [C.UNITS_EXCEEDED, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.PACK_PRODUCT_REQUIRED, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.NOT_CANCELLABLE, HttpStatus.CONFLICT],
  [C.NOTHING_TO_CHOOSE, HttpStatus.CONFLICT],
  [C.LOCATION_FORBIDDEN, HttpStatus.FORBIDDEN],
  [C.LOCATION_NOT_FOUND, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.LOCATION_CLOSED, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.INTERNAL, HttpStatus.INTERNAL_SERVER_ERROR],
  [A.FORBIDDEN, HttpStatus.FORBIDDEN],
  [A.EVERYTHING, HttpStatus.UNPROCESSABLE_ENTITY],
  [A.NOTHING, HttpStatus.UNPROCESSABLE_ENTITY],
  [A.UNITS, HttpStatus.UNPROCESSABLE_ENTITY],
  [A.CASH, HttpStatus.UNPROCESSABLE_ENTITY],
  [A.REASON, HttpStatus.UNPROCESSABLE_ENTITY],
  [A.CHANGED, HttpStatus.CONFLICT],
  [A.CONTRADICTED, HttpStatus.CONFLICT],
  ...ACCEPTANCE_BLOCKS.map((block) => [acceptanceBlockCodeOf(block), HttpStatus.CONFLICT] as const),
  [MOVE_CONFLICT_CODE, HttpStatus.CONFLICT],
  [ORDER_COMMENT_LIMIT_CODE, HttpStatus.UNPROCESSABLE_ENTITY],
  ...EXCHANGE_REASONS.map((reason) => [exchangeErrorCodeOf(reason), HttpStatus.CONFLICT] as const),
  [PLACEMENT.INVALID_INPUT, HttpStatus.BAD_REQUEST],
  [PLACEMENT.OUT_OF_STOCK, HttpStatus.UNPROCESSABLE_ENTITY],
  [PLACEMENT.PACK_REFUSED, HttpStatus.UNPROCESSABLE_ENTITY],
  [PLACEMENT.TOO_MANY_UNITS, HttpStatus.UNPROCESSABLE_ENTITY],
  [PLACEMENT.TOO_MANY_PRODUCTS, HttpStatus.UNPROCESSABLE_ENTITY],
  [PLACEMENT.DELIVERY_UNAVAILABLE, HttpStatus.UNPROCESSABLE_ENTITY],
  [PLACEMENT.ORDER_CHANGED, HttpStatus.CONFLICT],
  [PLACEMENT.STORE_UNAVAILABLE, HttpStatus.CONFLICT],
  [PLACEMENT.TOTAL_CHANGED, HttpStatus.CONFLICT],
  [PLACEMENT.KEY_REQUIRED, HttpStatus.BAD_REQUEST],
  [PLACEMENT.KEY_REUSED, HttpStatus.UNPROCESSABLE_ENTITY],
  [PLACEMENT.CLAIM_UNFINISHED, HttpStatus.CONFLICT],
]);

/** The `api/i18n` key of a code. i18next reads dots as nesting, so the dot becomes a dash. */
export const messageKeyOf = (code: string): string => `error.${code.replace('.', '-')}`;

const variablesOf = ({ code }: DomainError): Record<string, string> => {
  const max = orderSizeLimitOf(code);
  return max === undefined ? {} : { max: String(max) };
};

const detailsOf = (error: DomainError): Record<string, unknown> => {
  if (error instanceof AcceptanceContradictedError) return { returns: error.returns, mayReverse: error.mayReverse };
  return 'lineProblems' in error && Array.isArray(error.lineProblems) && error.lineProblems.length > 0
    ? { lineProblems: error.lineProblems }
    : {};
};

/** Returns' one REST error mapping (§3a.8): the status, the stable code and the translated message. */
@Catch()
export class ReturnsRestErrorFilter extends ServerFaultFilter {
  override catch(error: Error, host: ArgumentsHost): I18nError | undefined {
    if (!(error instanceof DomainError)) return super.catch(error, host);
    const { req, res } = parseContext(host);
    // Order-ops' word for an order out of reach: one answer for that on every route here.
    const code = error.code === ORDER_NOT_FOUND_CODE ? C.NOT_FOUND : error.code;
    const status = STATUS_OF_CODE.get(code) ?? HttpStatus.INTERNAL_SERVER_ERROR;
    const internal = status === HttpStatus.INTERNAL_SERVER_ERROR;
    if (internal) Logger.error(`Domain error with no REST status: ${code}`, LOG_CONTEXT);
    res.status(status).json({
      statusCode: status,
      code,
      message: internal
        ? INTERNAL_MESSAGE
        : ((req as Partial<I18nRequest>).t?.(messageKeyOf(code), variablesOf(error)) ?? code),
      ...detailsOf(error),
    });
    return undefined;
  }
}
