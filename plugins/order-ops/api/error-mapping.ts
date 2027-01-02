import { INTERNAL_MESSAGE, ServerFaultFilter, withoutFaultText } from '@cod/plugin-tenancy';
import { DomainError, orderSizeLimitOf } from '@cod/shared';
import { type ArgumentsHost, Catch, HttpStatus } from '@nestjs/common';
import { type I18nRequest, I18nError, Logger, LogLevel, parseContext } from '@vendure/core';
import { ORDER_OPS_ERROR_CODES } from '../domain/constants';
import { EditedCartRefusedError, OrderTotalChangedError } from '../domain/edit/errors';
import { OrderConfirmBlockedError, OrderPlacementRefusedError } from '../domain/errors';

const LOG_CONTEXT = 'OrderOpsApi';
const C = ORDER_OPS_ERROR_CODES;

/** The HTTP status of every code order-ops' API answers with; a foreign or unknown id is 404 (ADR 0002). */
const STATUS_OF_CODE: ReadonlyMap<string, HttpStatus> = new Map([
  [C.INVALID_INPUT, HttpStatus.BAD_REQUEST],
  [C.CANCEL_REASON_UNKNOWN, HttpStatus.NOT_FOUND],
  [C.CUSTOM_STATUS_UNKNOWN, HttpStatus.NOT_FOUND],
  [C.NAME_TAKEN, HttpStatus.CONFLICT],
  [C.SETTINGS_CONFLICT, HttpStatus.CONFLICT],
  [C.ORDER_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.COMMENT_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.COMMENT_LIMIT_REACHED, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.ILLEGAL_TRANSITION, HttpStatus.CONFLICT],
  [C.MOVE_CONFLICT, HttpStatus.CONFLICT],
  [C.ORDER_STATUS_UNKNOWN, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.CONFIRM_BLOCKED, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.DEVICE_MISSING, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.ORDER_NOT_PENDING, HttpStatus.CONFLICT],
  [C.CANCEL_REASON_REQUIRED, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.CANCEL_NOTE_REQUIRED, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.CANCEL_REASON_ARCHIVED, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.RESTORE_OUT_OF_STOCK, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.RESTORE_LINES_CANCELLED, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.RESTORE_OFFER_LIMIT, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.CANCEL_FULFILMENT_FIRST, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.PARCEL_IN_DOUBT, HttpStatus.CONFLICT],
  [C.PARCEL_ANSWER_FORBIDDEN, HttpStatus.FORBIDDEN],
  [C.PARCEL_ANSWER_OUTDATED, HttpStatus.CONFLICT],
  [C.SHIPMENT_MISSING, HttpStatus.CONFLICT],
  [C.ORDER_OUT_OF_STOCK, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.PACK_REFUSED, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.TOO_MANY_UNITS, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.TOO_MANY_PRODUCTS, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.DELIVERY_UNAVAILABLE, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.EDIT_DELIVERY_UNPRICED, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.ORDER_CHANGED, HttpStatus.CONFLICT],
  [C.STORE_UNAVAILABLE, HttpStatus.CONFLICT],
  [C.IDEMPOTENCY_KEY_REQUIRED, HttpStatus.BAD_REQUEST],
  [C.IDEMPOTENCY_KEY_REUSED, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.IDEMPOTENCY_CLAIM_UNFINISHED, HttpStatus.CONFLICT],
  [C.ORDER_NOT_EDITABLE, HttpStatus.CONFLICT],
  [C.NOTHING_TO_EDIT, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.EDIT_VARIANT_UNAVAILABLE, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.ORDER_TOTAL_CHANGED, HttpStatus.CONFLICT],
  [C.EDIT_PAYMENT_LOCKED, HttpStatus.CONFLICT],
  [C.MANUAL_DISCOUNT_EXCEEDS_GOODS, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.MANUAL_DISCOUNT_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.DISCOUNT_PERMISSION_REQUIRED, HttpStatus.FORBIDDEN],
  [C.EDIT_PERMISSION_REQUIRED, HttpStatus.FORBIDDEN],
  [C.CLIENT_HISTORY_REFUSED, HttpStatus.FORBIDDEN],
  [C.LIST_STORE_REFUSED, HttpStatus.FORBIDDEN],
  [C.LIST_STOCK_REFUSED, HttpStatus.FORBIDDEN],
  [C.LIST_CURSOR_INVALID, HttpStatus.BAD_REQUEST],
  [C.LIST_FILTER_INVALID, HttpStatus.BAD_REQUEST],
  [C.EXPORT_TOO_MANY_ROWS, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.EXPORT_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.BULK_INTERNAL, HttpStatus.INTERNAL_SERVER_ERROR],
  [C.ORDER_MERGE_NO_TWIN, HttpStatus.CONFLICT],
  [C.ORDER_MERGE_NOT_PENDING, HttpStatus.CONFLICT],
  [C.ORDER_MERGE_RESTORE_REFUSED, HttpStatus.CONFLICT],
  [C.EXCHANGE_RESTORE_REFUSED, HttpStatus.CONFLICT],
  [C.FOUND_PARCEL_RESTORE_REFUSED, HttpStatus.CONFLICT],
  [C.ORDER_MERGE_TOO_LARGE, HttpStatus.UNPROCESSABLE_ENTITY],
]);

/** The values a refusal's message names: a blocked confirm says why, an order too large its limit. */
const variablesOf = (error: DomainError): Record<string, string> => {
  if (error instanceof OrderConfirmBlockedError) return { reason: error.reason };
  const max = orderSizeLimitOf(error.code);
  return max === undefined ? {} : { max: String(max) };
};

/** What a refusal carries beyond its message, on REST and GraphQL alike: a changed total's preview, the refused lines. */
const detailsOf = (error: DomainError): Record<string, unknown> => {
  if (error instanceof OrderTotalChangedError) return { preview: error.preview };
  const isCartRefused = error instanceof EditedCartRefusedError || error instanceof OrderPlacementRefusedError;
  return isCartRefused && error.lineProblems.length > 0 ? { lineProblems: [...error.lineProblems] } : {};
};

/** The `api/i18n` key of a code. i18next reads dots as nesting, so the dot becomes a dash. */
export const messageKeyOf = (code: string): string => `error.${code.replace('.', '-')}`;

/** The message key of a refusal: a confirm blocked by a check that failed has its own sentence, not the raw id. */
const errorMessageKeyOf = (error: DomainError): string =>
  error instanceof OrderConfirmBlockedError && error.reason === C.PRE_CONFIRM_CHECK_FAILED
    ? messageKeyOf(C.PRE_CONFIRM_CHECK_FAILED)
    : messageKeyOf(error.code);

/** The HTTP status of a domain error; a code this API does not answer with is a fault of the server (500). */
export function restStatusOf(error: Pick<DomainError, 'code'>): HttpStatus {
  return STATUS_OF_CODE.get(error.code) ?? HttpStatus.INTERNAL_SERVER_ERROR;
}

/** A domain error this API answers as a refusal of the caller's request (a code with a status), not a server fault. */
export const isOrderRefusal = (error: unknown): error is DomainError =>
  error instanceof DomainError && STATUS_OF_CODE.has(error.code);

/** A refusal as GraphQL clients see it: `extensions.code` is the stable code, then its details; the message translated. */
export class OrderOpsApiError extends I18nError {
  constructor(error: DomainError) {
    // Info: refusals of the caller's input, not faults of the server.
    super(errorMessageKeyOf(error), variablesOf(error), error.code, LogLevel.Info);
    Object.assign(this.extensions, detailsOf(error));
  }
}

/** Runs a resolver body with order-ops' one domain-to-GraphQL error mapping (§3a.8). */
export async function withOrderOpsErrors<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error: unknown) {
    if (!(error instanceof DomainError)) throw withoutFaultText(error);
    if (!STATUS_OF_CODE.has(error.code)) Logger.error(`Domain error with no API mapping: ${error.code}`, LOG_CONTEXT);
    throw new OrderOpsApiError(error);
  }
}

/** The path without its query string, which may quote a filter value. */
const pathOf = (url: string): string => url.split('?')[0] ?? url;

/** The REST mapping of the same errors: the status, the stable code and the translated message. */
@Catch()
export class OrderOpsRestErrorFilter extends ServerFaultFilter {
  override catch(error: Error, host: ArgumentsHost): I18nError | undefined {
    if (!(error instanceof DomainError)) return super.catch(error, host);
    const { req, res } = parseContext(host);
    const status = restStatusOf(error);
    const internal = status === HttpStatus.INTERNAL_SERVER_ERROR;
    if (internal) Logger.error(`Domain error with no REST status: ${error.code}`, LOG_CONTEXT);
    const variables = variablesOf(error);
    res.status(status).json({
      statusCode: status,
      code: error.code,
      message: internal
        ? INTERNAL_MESSAGE
        : ((req as Partial<I18nRequest>).t?.(errorMessageKeyOf(error), variables) ?? error.code),
      ...variables,
      ...detailsOf(error),
      path: pathOf(req.url),
    });
    return undefined;
  }
}
