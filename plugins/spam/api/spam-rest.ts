import {
  type DomainError,
  type HeldReleasedView,
  type HoldReleaseResult,
  ruleDraftSchema,
  SPAM_ERROR_CODES,
  type SpamRuleDraft,
} from '@cod/shared';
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
import {
  SpamBusinessRefusedError,
  SpamRuleListsTooLargeError,
  SpamRuleNotFoundError,
  SpamRuleOrderError,
  SpamRuleOutdatedError,
  SpamRulesFullError,
  SpamStoreRefusedError,
  TrustedDevicesFullError,
} from '../domain/errors';

/**
 * The one error mapping of the spam REST API (§3a.8): input that fails its schema is 400 with the field paths (never
 * the values), a store or business the caller holds no grant on is 403, an unknown hold, row or rule is 404, a full
 * trusted device list or rule list is 409. Anything else is a fault: logged here by type and stack, answered as a bare 500 that never
 * quotes a database message.
 */
export function parsed<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const fields = result.error.issues.map((issue) => issue.path.join('.'));
  throw new BadRequestException({ code: SPAM_ERROR_CODES.INVALID_INPUT, fields });
}

/** One refusal of a rule draft: where, its stable code (`SPAM_RULE_ISSUES`, else `zod.<code>`) and its params. */
interface RuleIssueBody {
  readonly path: string;
  readonly code: string;
  readonly params?: unknown;
}

/**
 * {@link parsed} for a rule draft (D4601): the 400 also lists each refusal's stable code and params, which the
 * dashboard translates; never the value nor zod's prose.
 */
export function parsedDraft(input: unknown): SpamRuleDraft {
  const result = ruleDraftSchema.safeParse(input);
  if (result.success) return result.data;
  const issues = result.error.issues.map((issue): RuleIssueBody => {
    const path = issue.path.join('.');
    if (issue.code !== 'custom') return { path, code: `zod.${issue.code}` };
    return issue.params === undefined
      ? { path, code: issue.message }
      : { path, code: issue.message, params: issue.params };
  });
  const fields = issues.map((issue) => issue.path);
  throw new BadRequestException({ code: SPAM_ERROR_CODES.INVALID_INPUT, fields, issues });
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

const CONFLICTS = [TrustedDevicesFullError, SpamRulesFullError, SpamRuleOutdatedError] as const;

/** The HTTP answer of a spam refusal, or null for an error that is not one. */
function refusalOf(error: unknown): HttpException | null {
  if (error instanceof SpamStoreRefusedError || error instanceof SpamBusinessRefusedError) {
    return new ForbiddenException({ code: error.code });
  }
  if (CONFLICTS.some((Conflict) => error instanceof Conflict)) {
    return new ConflictException({ code: (error as DomainError).code });
  }
  if (error instanceof SpamRuleNotFoundError) return notFound(error.code);
  if (error instanceof SpamRuleOrderError) return new BadRequestException({ code: error.code, fields: ['ids'] });
  if (error instanceof SpamRuleListsTooLargeError) {
    const issues: RuleIssueBody[] = [{ path: 'conditions', ...error.issue }];
    return new BadRequestException({ code: error.code, fields: ['conditions'], issues });
  }
  return error instanceof HttpException ? error : null;
}

/** Runs a handler body, turning the spam refusals into their 4xx answer and anything else into a logged 500. */
export async function spamCall<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error: unknown) {
    throw refusalOf(error) ?? faultOf(error);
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
