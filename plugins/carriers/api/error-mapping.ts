import { CARRIER_ACCOUNT_ERROR_CODES as C, DomainError } from '@cod/shared';
import { type ArgumentsHost, Catch, type ExceptionFilter, HttpStatus } from '@nestjs/common';
import { type I18nRequest, Logger, parseContext } from '@vendure/core';
import { CarrierFieldsError } from '../domain/errors';

const LOG_CONTEXT = 'CarriersApi';
/** What a client reads for a fault of the server: never SQL, an entity name or a stack. */
const INTERNAL_MESSAGE = 'The request could not be completed';

/** Text the secret store cannot keep, such as half a character: the caller's input, like any other bad body. */
const SECRET_INVALID = 'tenant-secret.invalid-value';

/** The HTTP status of every code the carriers API answers with; a foreign or unknown account id is 404 (ADR 0002). */
const STATUS_OF_CODE: ReadonlyMap<string, HttpStatus> = new Map([
  [C.INVALID_INPUT, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.FIELDS_INVALID, HttpStatus.BAD_REQUEST],
  [C.SYSTEM_UNAVAILABLE, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.ASSIGNEE_NOT_ELIGIBLE, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.AUTH_FAILED, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.BUSY, HttpStatus.CONFLICT],
  [C.CHANGED, HttpStatus.CONFLICT],
]);

/** The `api/i18n` key of a code. i18next reads dots as nesting, so the dot becomes a dash. */
export const messageKeyOf = (code: string): string => `error.${code.replace('.', '-')}`;

/** The code a client reads for `error`. */
const codeOf = (error: DomainError): string => (error.code === SECRET_INVALID ? C.INVALID_INPUT : error.code);

/** The path without its query string. */
const pathOf = (url: string): string => url.split('?')[0] ?? url;

/** Carriers' one REST error mapping (§3a.8): the status, the stable code, the translated message and any refused fields. */
@Catch(DomainError)
export class CarriersRestErrorFilter implements ExceptionFilter<DomainError> {
  catch(error: DomainError, host: ArgumentsHost): void {
    const { req, res } = parseContext(host);
    const code = codeOf(error);
    const status = STATUS_OF_CODE.get(code) ?? HttpStatus.INTERNAL_SERVER_ERROR;
    const internal = status === HttpStatus.INTERNAL_SERVER_ERROR;
    if (internal) Logger.error(`Domain error with no REST status: ${code}`, LOG_CONTEXT);
    res.status(status).json({
      statusCode: status,
      code,
      message: internal ? INTERNAL_MESSAGE : ((req as Partial<I18nRequest>).t?.(messageKeyOf(code)) ?? code),
      path: pathOf(req.url),
      ...(error instanceof CarrierFieldsError ? { fields: error.problems } : {}),
    });
  }
}
