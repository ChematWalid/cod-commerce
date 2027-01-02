import { DomainError } from '@cod/shared';
import { type ArgumentsHost, Catch, HttpException, InternalServerErrorException } from '@nestjs/common';
import { ExceptionLoggerFilter, I18nError } from '@vendure/core';
import { answeredJsonRequired } from './json-required';

/** What a client reads for a fault of the server: never SQL, an entity name or a stack. */
export const INTERNAL_MESSAGE = 'The request could not be completed';

/** A stack line naming a call site; the lines before them repeat the message, which may quote the caller's data. */
const STACK_FRAME = /^\s+at /u;

/**
 * `error` itself when it is an answer to the caller; a fault of the server (a driver error, a bug) becomes a bare 500
 * that keeps only its class and call sites, so neither the client, the log nor the error tracker reads its text (#593).
 */
export function withoutFaultText(error: unknown): Error {
  if (error instanceof DomainError || error instanceof HttpException || error instanceof I18nError) return error;
  const fault = error instanceof Error ? error : new Error(typeof error);
  const frames = (fault.stack ?? '').split('\n').filter((line) => STACK_FRAME.test(line));
  const bare = new InternalServerErrorException(INTERNAL_MESSAGE);
  bare.name = fault.name;
  bare.stack = [`${fault.name}: ${INTERNAL_MESSAGE}`, ...frames].join('\n');
  return bare;
}

/** Vendure's own filter without the text of a server fault: the base of a plugin's REST error mapping. */
@Catch()
export class ServerFaultFilter extends ExceptionLoggerFilter {
  override catch(error: Error, host: ArgumentsHost): I18nError | undefined {
    if (answeredJsonRequired(error, host)) return undefined;
    return super.catch(withoutFaultText(error), host);
  }
}
