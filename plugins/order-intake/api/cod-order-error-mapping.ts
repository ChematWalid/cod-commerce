import { ForbiddenError, InternalServerError, Logger, UserInputError } from '@vendure/core';
import { CodOrderCursorInvalidError, CodOrderStoreRefusedError } from '../domain/cod-order-list';
import { CodOrderFilterInvalidError } from '../domain/cod-order-list-filter';

const LOG_CONTEXT = 'OrderIntakeApi';
/** What a client reads for a fault of the server: a stable key, never SQL, a value or a host (D2136). */
const INTERNAL_MESSAGE_KEY = 'error.cod-orders-internal';

/** A stack line naming a call site; the lines before them repeat the message. */
const STACK_FRAME = /^\s+at /;

/** The call sites of a stack, without its `<name>: <message>` head, which may span several lines. */
const framesOf = (stack: string | undefined): string =>
  (stack ?? '')
    .split('\n')
    .filter((line) => STACK_FRAME.test(line))
    .join('\n');

/** Logs a fault with its type and stack frames only: a database message may quote the caller's data. */
function logFault(error: unknown): void {
  const fault = error instanceof Error ? error : new Error(`Non-error thrown: ${typeof error}`);
  Logger.error(`Order list fault: ${fault.name}`, LOG_CONTEXT, framesOf(fault.stack));
}

/**
 * The one error mapping of the order list (§3a.8): a refused store answers like other tenant misses (`FORBIDDEN`,
 * D3423), a cursor or filter the list does not know a validation error, a permission refusal stays itself; anything
 * else is a fault of the server, logged here and answered as a generic internal error.
 */
export async function withCodOrderErrors<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error: unknown) {
    if (error instanceof CodOrderStoreRefusedError || error instanceof ForbiddenError) throw new ForbiddenError();
    if (error instanceof CodOrderCursorInvalidError || error instanceof CodOrderFilterInvalidError) {
      throw new UserInputError(error.code);
    }
    logFault(error);
    throw new InternalServerError(INTERNAL_MESSAGE_KEY);
  }
}
