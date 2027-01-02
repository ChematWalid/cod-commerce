import { INTERNAL_MESSAGE, ServerFaultFilter } from '@cod/plugin-tenancy';
import { DomainError, MOVE_CONFLICT_CODE } from '@cod/shared';
import { type ArgumentsHost, Catch, HttpStatus } from '@nestjs/common';
import { type I18nError, type I18nRequest, Logger, parseContext } from '@vendure/core';
import { DISTRIBUTION_ERROR_CODES as C } from '../domain/constants';

const LOG_CONTEXT = 'DistributionApi';

/** The HTTP status of every code distribution's API answers with; a foreign or unknown rule id is 404 (ADR 0002). */
const STATUS_OF_CODE: ReadonlyMap<string, HttpStatus> = new Map([
  [C.INVALID_INPUT, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.RECLAIM_EXCEEDS_WEEK, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.RULE_NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.OUTDATED, HttpStatus.CONFLICT],
  [C.RULE_LIMIT, HttpStatus.CONFLICT],
  [C.RULE_ORDER_MISMATCH, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.TARGET_UNKNOWN, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.STORE_UNKNOWN, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.ASSIGNEE_NOT_ELIGIBLE, HttpStatus.UNPROCESSABLE_ENTITY],
  [C.SETTINGS_INVALID, HttpStatus.CONFLICT],
  [MOVE_CONFLICT_CODE, HttpStatus.CONFLICT],
]);

/** The `api/i18n` key of a code. i18next reads dots as nesting, so the dot becomes a dash. */
export const messageKeyOf = (code: string): string => `error.${code.replace('.', '-')}`;

/** The HTTP status of a domain error; a code this API does not answer with is a fault of the server (500). */
export const restStatusOf = (error: DomainError): HttpStatus =>
  STATUS_OF_CODE.get(error.code) ?? HttpStatus.INTERNAL_SERVER_ERROR;

/** The path without its query string. */
const pathOf = (url: string): string => url.split('?')[0] ?? url;

/** Distribution's one REST error mapping (§3a.8): the status, the stable code and the translated message. */
@Catch()
export class DistributionRestErrorFilter extends ServerFaultFilter {
  override catch(error: Error, host: ArgumentsHost): I18nError | undefined {
    if (!(error instanceof DomainError)) return super.catch(error, host);
    const { req, res } = parseContext(host);
    const status = restStatusOf(error);
    const internal = status === HttpStatus.INTERNAL_SERVER_ERROR;
    if (internal) Logger.error(`Domain error with no REST status: ${error.code}`, LOG_CONTEXT);
    res.status(status).json({
      statusCode: status,
      code: error.code,
      message: internal
        ? INTERNAL_MESSAGE
        : ((req as Partial<I18nRequest>).t?.(messageKeyOf(error.code)) ?? error.code),
      path: pathOf(req.url),
    });
    return undefined;
  }
}
