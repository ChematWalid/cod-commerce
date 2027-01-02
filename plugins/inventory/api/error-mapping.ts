import { INTERNAL_MESSAGE, ServerFaultFilter } from '@cod/plugin-tenancy';
import {
  CARRIER_LIMITS,
  DISPATCH_WAIT_HOURS,
  DomainError,
  INVENTORY_ERROR_CODES as C,
  STOCK_SHEET_MAX_ROWS,
} from '@cod/shared';
import { type ArgumentsHost, Catch, HttpStatus } from '@nestjs/common';
import { type I18nError, type I18nRequest, Logger, parseContext } from '@vendure/core';
import { CountRefusedError, PackNotCountedError, SheetTooLongError, ShipmentOpenError } from '../domain/errors';
import { OptionPricesDifferError } from '../domain/option-errors';
import { LocationAwaitsAnswerError } from '../domain/locations/errors';

const LOG_CONTEXT = 'InventoryApi';

export const STATUS_OF_CODE: ReadonlyMap<string, HttpStatus> = new Map<string, HttpStatus>([
  [C.INVALID_INPUT, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.ITEM_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.OPTION_REMOVED, HttpStatus.CONFLICT],
  [C.OPTION_NOT_COUNTED, HttpStatus.CONFLICT],
  [C.OPTION_PRICES_DIFFER, HttpStatus.CONFLICT],
  [C.OPTION_PRICE_MISSING, HttpStatus.CONFLICT],
  [C.ENTRY_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.STORE_STOCK_FORBIDDEN, HttpStatus.FORBIDDEN],
  [C.EVERY_STORE_NEEDED, HttpStatus.FORBIDDEN],
  [C.PACK_NOT_COUNTED, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.NOT_ENOUGH_ON_SHELF, HttpStatus.CONFLICT],
  [C.NOT_ENOUGH_DAMAGED, HttpStatus.CONFLICT],
  [C.ALREADY_PAID_NOT_RECEIVED, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.IDEMPOTENCY_KEY_REQUIRED, HttpStatus.BAD_REQUEST],
  [C.IDEMPOTENCY_KEY_REUSED, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.ORDER_BEING_SENT, HttpStatus.CONFLICT],
  [C.ORDER_WAITING, HttpStatus.CONFLICT],
  [C.ORDER_IN_DOUBT, HttpStatus.CONFLICT],
  [C.SHIPMENT_UNFINISHED, HttpStatus.CONFLICT],
  [C.COUNT_UNANSWERED, HttpStatus.CONFLICT],
  [C.COUNT_CHANGED, HttpStatus.CONFLICT],
  [C.TOTAL_TOO_LARGE, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.LOCATION_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.LOCATION_CLOSED, HttpStatus.CONFLICT],
  [C.LOCATION_CANNOT_BE_DEFAULT, HttpStatus.CONFLICT],
  [C.LOCATION_IS_DEFAULT, HttpStatus.CONFLICT],
  [C.LOCATION_HOLDS_REST, HttpStatus.CONFLICT],
  [C.LOCATION_HOLDS_STOCK, HttpStatus.CONFLICT],
  [C.LOCATION_IS_SENDING, HttpStatus.CONFLICT],
  [C.LOCATION_AWAITS_ANSWER, HttpStatus.CONFLICT],
  [C.TOO_MANY_LOCATIONS, HttpStatus.CONFLICT],
  [C.PACKAGING_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.PACKAGING_PRODUCT_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.TOO_MANY_PACKAGINGS, HttpStatus.CONFLICT],
  [C.SHEET_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.SHEET_UNREADABLE, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.SHEET_TOO_LARGE, HttpStatus.PAYLOAD_TOO_LARGE],
  [C.SHEET_TOO_LONG, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.SHEET_HEADER_MISSING, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.SHEET_CHANGED, HttpStatus.CONFLICT],
  [C.SHEET_PRICE_FORBIDDEN, HttpStatus.FORBIDDEN],
  [C.SHEET_LOCATION_FORBIDDEN, HttpStatus.FORBIDDEN],
  [C.SHEET_LOCATION_MISSING, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.SHEET_LOW_LEVEL_FORBIDDEN, HttpStatus.FORBIDDEN],
  [C.MISSING_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.MISSING_CHANGED, HttpStatus.CONFLICT],
  [C.MISSING_PARCEL_LOST, HttpStatus.CONFLICT],
  [C.ORDER_COSTS_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.ORDER_COSTS_CHANGED, HttpStatus.CONFLICT],
  [C.CONFLICT, HttpStatus.CONFLICT],
]);

export const messageKeyOf = (code: string): string => `error.${code.replace('.', '-')}`;

type Translate = I18nRequest['t'];

const unnamedOrderKeyOf = (code: string): string =>
  code === C.SHIPMENT_UNFINISHED ? 'order.unnamed-any' : 'order.unnamed';

const wordsFor = (error: DomainError, t: Translate): Record<string, string | number> => {
  if (error instanceof SheetTooLongError) return { max: STOCK_SHEET_MAX_ROWS };
  if (error instanceof LocationAwaitsAnswerError) {
    const { orderNumber: number } = error;
    return { page: number === null ? t('order.page-unnamed') : t('order.page-named', { number }) };
  }
  if (!(error instanceof ShipmentOpenError)) return {};
  const { orderNumber: number } = error.shipment;
  return {
    order: number === null ? t(unnamedOrderKeyOf(error.code)) : t('order.named', { number }),
    minutes: CARRIER_LIMITS.dispatchGiveUpMinutes,
    hours: DISPATCH_WAIT_HOURS,
  };
};

const messageOf = (error: DomainError, t: Translate | undefined): string =>
  t === undefined ? error.code : t(messageKeyOf(error.code), wordsFor(error, t));

export function detailsOf(error: DomainError): object {
  if (error instanceof PackNotCountedError) return { products: error.products };
  if (error instanceof ShipmentOpenError) return { orderNumber: error.shipment.orderNumber };
  if (error instanceof LocationAwaitsAnswerError) return { orderNumber: error.orderNumber };
  if (error instanceof CountRefusedError) return { count: error.count };
  if (error instanceof OptionPricesDifferError) return error.prices === undefined ? {} : { prices: error.prices };
  return {};
}

@Catch()
export class InventoryRestErrorFilter extends ServerFaultFilter {
  override catch(error: Error, host: ArgumentsHost): I18nError | undefined {
    if (!(error instanceof DomainError)) return super.catch(error, host);
    const { req, res } = parseContext(host);
    const { code } = error;
    const status = STATUS_OF_CODE.get(code) ?? HttpStatus.INTERNAL_SERVER_ERROR;
    const isInternal = status === HttpStatus.INTERNAL_SERVER_ERROR;
    if (isInternal) Logger.error(`Domain error with no REST status: ${code}`, LOG_CONTEXT);
    res.status(status).json({
      statusCode: status,
      code,
      message: isInternal ? INTERNAL_MESSAGE : messageOf(error, (req as Partial<I18nRequest>).t),
      ...detailsOf(error),
    });
    return undefined;
  }
}
