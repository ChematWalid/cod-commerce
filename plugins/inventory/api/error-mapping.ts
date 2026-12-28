import { DISPATCH_GIVE_UP_MS } from '@cod/plugin-carriers';
import { INTERNAL_MESSAGE, ServerFaultFilter } from '@cod/plugin-tenancy';
import { DomainError, INVENTORY_ERROR_CODES as C } from '@cod/shared';
import { type ArgumentsHost, Catch, HttpStatus } from '@nestjs/common';
import { type I18nError, type I18nRequest, Logger, parseContext } from '@vendure/core';
import { PackNotCountedError, ShipmentOpenError } from '../domain/errors';

const LOG_CONTEXT = 'InventoryApi';

export const STATUS_OF_CODE: ReadonlyMap<string, HttpStatus> = new Map<string, HttpStatus>([
  [C.INVALID_INPUT, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.ITEM_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.PACK_NOT_COUNTED, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.NOT_ENOUGH_ON_SHELF, HttpStatus.CONFLICT],
  [C.NOT_ENOUGH_DAMAGED, HttpStatus.CONFLICT],
  [C.IDEMPOTENCY_KEY_REQUIRED, HttpStatus.BAD_REQUEST],
  [C.IDEMPOTENCY_KEY_REUSED, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.ORDER_BEING_SENT, HttpStatus.CONFLICT],
  [C.SHIPMENT_UNFINISHED, HttpStatus.CONFLICT],
  [C.TOTAL_TOO_LARGE, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.CONFLICT, HttpStatus.CONFLICT],
]);

export const messageKeyOf = (code: string): string => `error.${code.replace('.', '-')}`;

type Translate = I18nRequest['t'];

const GIVE_UP_MINUTES = DISPATCH_GIVE_UP_MS / 60_000;

const wordsFor = (error: DomainError, t: Translate): Record<string, string | number> => {
  if (!(error instanceof ShipmentOpenError)) return {};
  const number = error.named?.orderNumber ?? null;
  return { order: number === null ? t('order.unnamed') : t('order.named', { number }), minutes: GIVE_UP_MINUTES };
};

const messageOf = (error: DomainError, t: Translate | undefined): string =>
  t === undefined ? error.code : t(messageKeyOf(error.code), wordsFor(error, t));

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
      ...(error instanceof PackNotCountedError ? { products: error.products } : {}),
    });
    return undefined;
  }
}
