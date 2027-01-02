import { INTERNAL_MESSAGE, ServerFaultFilter } from '@cod/plugin-tenancy';
import {
  CARRIER_ACCOUNT_ERROR_CODES as C,
  type CountedSinceView,
  DomainError,
  MOVE_CONFLICT_CODE,
  ORDER_CARRIER_ERROR_CODES as O,
} from '@cod/shared';
import { type ArgumentsHost, Catch, HttpStatus } from '@nestjs/common';
import { type I18nError, type I18nRequest, Logger, parseContext } from '@vendure/core';
import {
  CarrierAccountParcelsError,
  CarrierFieldsError,
  DoubtAnsweredError,
  ParcelCountedSinceError,
  type SettledAs,
} from '../domain/errors';

const LOG_CONTEXT = 'CarriersApi';

/** Text the secret store cannot keep, such as half a character: the caller's input, like any other bad body. */
const SECRET_INVALID = 'tenant-secret.invalid-value';

/** The HTTP status of every code the carriers API answers with; a foreign or unknown id is 404 (ADR 0002). */
const STATUS_OF_CODE: ReadonlyMap<string, HttpStatus> = new Map([
  [C.INVALID_INPUT, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.FIELDS_INVALID, HttpStatus.BAD_REQUEST],
  [C.SYSTEM_UNAVAILABLE, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.ASSIGNEE_NOT_ELIGIBLE, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.AUTH_FAILED, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.BUSY, HttpStatus.CONFLICT],
  [C.HAS_PARCELS, HttpStatus.CONFLICT],
  [C.HAS_PARCELS_IN_DOUBT, HttpStatus.CONFLICT],
  [C.CHANGED, HttpStatus.CONFLICT],
  [O.ORDER_NOT_FOUND, HttpStatus.NOT_FOUND],
  [O.ORDER_NOT_CONFIRMED, HttpStatus.CONFLICT],
  [O.PARCEL_LIVE, HttpStatus.CONFLICT],
  [O.BATCH_NOT_FOUND, HttpStatus.NOT_FOUND],
  [O.LOCATION_NOT_FOUND, HttpStatus.NOT_FOUND],
  [O.LOCATION_UNAVAILABLE, HttpStatus.CONFLICT],
  [O.LOCATION_FORBIDDEN, HttpStatus.FORBIDDEN],
  [O.PARCEL_NOT_FOUND, HttpStatus.NOT_FOUND],
  [O.PARCEL_ANSWERED, HttpStatus.CONFLICT],
  [O.PARCEL_FOUND, HttpStatus.CONFLICT],
  [O.TRACKING_NUMBER_REQUIRED, HttpStatus.UNPROCESSABLE_ENTITY],
  [O.CARRIER_PARCEL_ID_REQUIRED, HttpStatus.UNPROCESSABLE_ENTITY],
  [O.TRACKING_NUMBER_TAKEN, HttpStatus.CONFLICT],
  [O.ORDER_CANNOT_FOLLOW, HttpStatus.CONFLICT],
  [O.PARCEL_NOT_BY_HAND, HttpStatus.CONFLICT],
  [O.PARCEL_COUNTED_SINCE, HttpStatus.CONFLICT],
  [MOVE_CONFLICT_CODE, HttpStatus.CONFLICT],
]);

/** The `api/i18n` key of a code. i18next reads dots as nesting, so the dot becomes a dash. */
export const messageKeyOf = (code: string): string => `error.${code.replace('.', '-')}`;

/** The code a client reads for `error`. */
const codeOf = (error: DomainError): string => (error.code === SECRET_INVALID ? C.INVALID_INPUT : error.code);

/** The HTTP status of a domain error; a code this API does not answer with is a fault of the server (500). */
export const restStatusOf = (error: DomainError): HttpStatus =>
  STATUS_OF_CODE.get(codeOf(error)) ?? HttpStatus.INTERNAL_SERVER_ERROR;

/** The path without its query string. */
const pathOf = (url: string): string => url.split('?')[0] ?? url;

/** What a refusal's body and message say beyond its code. */
function detailOf(error: DomainError): {
  readonly fields?: unknown;
  readonly parcels?: number;
  readonly answer?: SettledAs | null;
  readonly countedSince?: readonly CountedSinceView[];
} {
  if (error instanceof CarrierFieldsError) return { fields: error.problems };
  if (error instanceof DoubtAnsweredError) return { answer: error.answer };
  if (error instanceof ParcelCountedSinceError) return { countedSince: error.countedSince };
  return error instanceof CarrierAccountParcelsError ? { parcels: error.parcels } : {};
}

/** Carriers' one REST error mapping (§3a.8): the status, the stable code, the translated message and its detail. */
@Catch()
export class CarriersRestErrorFilter extends ServerFaultFilter {
  override catch(error: Error, host: ArgumentsHost): I18nError | undefined {
    if (!(error instanceof DomainError)) return super.catch(error, host);
    const { req, res } = parseContext(host);
    const code = codeOf(error);
    const status = restStatusOf(error);
    const internal = status === HttpStatus.INTERNAL_SERVER_ERROR;
    const detail = detailOf(error);
    if (internal) Logger.error(`Domain error with no REST status: ${code}`, LOG_CONTEXT);
    res.status(status).json({
      statusCode: status,
      code,
      message: internal ? INTERNAL_MESSAGE : ((req as Partial<I18nRequest>).t?.(messageKeyOf(code), detail) ?? code),
      path: pathOf(req.url),
      ...detail,
    });
    return undefined;
  }
}
