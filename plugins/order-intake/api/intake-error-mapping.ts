import { StorefrontStoreRefusedError } from '@cod/plugin-tenancy';
import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { AbandonedBodyInvalidError } from '../domain/abandoned-checkout';
import { INTAKE_CACHE_CONTROL } from '../domain/constants';
import { IntakeDraftInvalidError, IntakeStoreUnavailableError } from '../domain/errors';
import { VisitorBodyInvalidError } from '../domain/visitor';

const LOG_CONTEXT = 'OrderIntakeApi';
/** From this status on, the error is the server's fault and is logged. */
const SERVER_FAULT: number = HttpStatus.INTERNAL_SERVER_ERROR;

/**
 * An intake answer that is not a 201 (409, 403, 202): thrown by the controller so this filter writes its status and
 * body, since Nest would overwrite a status set on the response.
 */
export class IntakeAnswer extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown,
  ) {
    super(`intake answered ${String(status)}`);
    this.name = 'IntakeAnswer';
  }
}

/** What a caught error answers: a status and, when the caller may read one, a JSON body. */
interface IntakeRefusal {
  readonly status: number;
  readonly body?: unknown;
}

/** The part of the HTTP response the filter writes. */
interface FilterResponse {
  headersSent?: boolean;
  setHeader(name: string, value: string): void;
  status(code: number): { end(): void; json(body: unknown): void };
}

const isInvalidBody = (
  error: unknown,
): error is IntakeDraftInvalidError | AbandonedBodyInvalidError | VisitorBodyInvalidError =>
  error instanceof IntakeDraftInvalidError ||
  error instanceof AbandonedBodyInvalidError ||
  error instanceof VisitorBodyInvalidError;

/** The answer a caught error gets: only order-intake answers and errors carry a body. */
export function intakeRefusalOf(error: unknown): IntakeRefusal {
  if (error instanceof IntakeAnswer) return { status: error.status, body: error.body };
  if (isInvalidBody(error)) {
    return { status: HttpStatus.BAD_REQUEST, body: { code: error.code } };
  }
  if (error instanceof IntakeStoreUnavailableError || error instanceof StorefrontStoreRefusedError) {
    return { status: HttpStatus.NOT_FOUND };
  }
  if (error instanceof HttpException && error.getStatus() < SERVER_FAULT) return { status: error.getStatus() };
  return { status: HttpStatus.INTERNAL_SERVER_ERROR };
}

/**
 * The one error mapping of the intake's store routes (orders, abandoned checkouts, visitor track and beacon; copy of
 * the storefront quote mapping): a refused body answers 400 `{ code }` (`order.invalid-draft`, `abandoned.invalid-body`,
 * `visitor.invalid-body`); a refused or unavailable store an empty 404, so a caller cannot tell an unknown store from a
 * foreign one; the intake's own answers their status and body; anything else an empty 500, logged by class name only
 * (its message could hold SQL or a value). Nothing is cached.
 */
@Catch()
export class IntakeErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    const refusal = intakeRefusalOf(error);
    if (refusal.status >= SERVER_FAULT) {
      Logger.error(`An order intake failed: ${error instanceof Error ? error.name : typeof error}`, LOG_CONTEXT);
    }
    const response = host.switchToHttp().getResponse<FilterResponse>();
    if (response.headersSent === true) return;
    response.setHeader('Cache-Control', INTAKE_CACHE_CONTROL);
    if (refusal.body === undefined) {
      response.status(refusal.status).end();
      return;
    }
    response.status(refusal.status).json(refusal.body);
  }
}
