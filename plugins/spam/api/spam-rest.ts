import { type HeldReleasedView, type HoldReleaseResult, SPAM_ERROR_CODES } from '@cod/shared';
import {
  type ArgumentsHost,
  BadRequestException,
  Catch,
  ConflictException,
  type ExceptionFilter,
  ForbiddenException,
  HttpException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { Logger } from '@vendure/core';
import type { z } from 'zod';
import { SpamBusinessRefusedError, SpamStoreRefusedError, TrustedDevicesFullError } from '../domain/errors';

/**
 * The one error mapping of the spam REST API (§3a.8): input that fails its schema is 400 with the field paths (never
 * the values), a store or business the caller holds no grant on is 403, an unknown hold or row is 404, a full trusted
 * device list is 409. Anything else is a fault: logged here by type and stack, answered as a bare 500 that never
 * quotes a database message.
 */
export function parsed<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const fields = result.error.issues.map((issue) => issue.path.join('.'));
  throw new BadRequestException({ code: SPAM_ERROR_CODES.INVALID_INPUT, fields });
}

const LOG_CONTEXT = 'SpamApi';
const INTERNAL_CODE = 'spam.internal';
/** A stack line naming a call site; the lines before them repeat the message, which may quote the caller's data. */
const STACK_FRAME = /^\s+at /u;

function faultOf(error: unknown): InternalServerErrorException {
  const fault = error instanceof Error ? error : new Error(`Non-error thrown: ${typeof error}`);
  const frames = (fault.stack ?? '')
    .split('\n')
    .filter((line) => STACK_FRAME.test(line))
    .join('\n');
  Logger.error(`Spam API fault: ${fault.name}`, LOG_CONTEXT, frames);
  return new InternalServerErrorException({ code: INTERNAL_CODE });
}

/** Runs a handler body, turning the spam refusals into 403 and a full trusted device list into 409. */
export async function spamCall<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error: unknown) {
    if (error instanceof SpamStoreRefusedError || error instanceof SpamBusinessRefusedError) {
      throw new ForbiddenException({ code: error.code });
    }
    if (error instanceof TrustedDevicesFullError) throw new ConflictException({ code: error.code });
    if (error instanceof HttpException) throw error;
    throw faultOf(error);
  }
}

/** The part of the HTTP response the filter writes. */
interface FilterResponse {
  status(code: number): { json(body: unknown): void };
}

/**
 * Writes a spam answer's own body (`{code, ...}`): Vendure's global filter would replace it with its generic
 * `{statusCode, message}`, losing the stable code the clients branch on.
 */
@Catch(HttpException)
export class SpamRestFilter implements ExceptionFilter<HttpException> {
  catch(error: HttpException, host: ArgumentsHost): void {
    host.switchToHttp().getResponse<FilterResponse>().status(error.getStatus()).json(error.getResponse());
  }
}

/** A 404 for a row the caller's business and stores do not hold. */
export const notFound = (code: string): NotFoundException => new NotFoundException({ code });

/**
 * The answer of "Not spam" (D4507): the order and its number; 404 for a hold the caller cannot reach, 409 for one
 * a concurrent review handled, or one that cannot be placed now (with why, the hold stays).
 */
export function releasedOf(result: HoldReleaseResult): HeldReleasedView {
  switch (result.kind) {
    case 'released':
      return { codOrderId: result.codOrderId, orderNumber: result.orderNumber };
    case 'not_found':
      throw notFound(SPAM_ERROR_CODES.HOLD_NOT_FOUND);
    case 'already_handled':
      throw new ConflictException({ code: SPAM_ERROR_CODES.HOLD_ALREADY_HANDLED });
    case 'unavailable':
      throw new ConflictException({ code: SPAM_ERROR_CODES.HOLD_UNAVAILABLE, reason: result.reason });
  }
}
