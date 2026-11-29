import {
  CONNECTION_EXCEPTION_SQLSTATE_CLASS,
  CONNECTION_FAULT_MAX_DEPTH,
  CONNECTION_FAULT_MESSAGE_PREFIXES,
  CONNECTION_FAULT_SOCKET_CODES,
  CONNECTION_FAULT_SQLSTATES,
} from './spool-constants';

/** The fields an error from node-postgres, TypeORM or a Node socket may carry. */
interface ErrorFields {
  readonly code?: unknown;
  readonly message?: unknown;
  readonly cause?: unknown;
  readonly driverError?: unknown;
  readonly errors?: unknown;
}

const isObject = (value: unknown): value is ErrorFields => typeof value === 'object' && value !== null;

/** A SQLSTATE is five characters; a Node error code such as `ECONNREFUSED` is longer. */
const SQLSTATE_LENGTH = 5;

const isConnectionException = (code: string): boolean =>
  code.length === SQLSTATE_LENGTH && code.startsWith(CONNECTION_EXCEPTION_SQLSTATE_CLASS);

function hasFaultCode(code: unknown): boolean {
  if (typeof code !== 'string') return false;
  return (
    isConnectionException(code) ||
    CONNECTION_FAULT_SQLSTATES.includes(code) ||
    CONNECTION_FAULT_SOCKET_CODES.includes(code)
  );
}

const hasFaultMessage = (message: unknown): boolean =>
  typeof message === 'string' && CONNECTION_FAULT_MESSAGE_PREFIXES.some((prefix) => message.startsWith(prefix));

/** The errors `error` wraps: TypeORM's `driverError`, a `cause`, and an aggregate's (Node's happy eyeballs) `errors`. */
function wrapped(error: ErrorFields): unknown[] {
  const inner: unknown[] = [error.driverError, error.cause];
  if (Array.isArray(error.errors)) inner.push(...(error.errors as unknown[]));
  return inner.filter((value) => value !== undefined);
}

function faultAt(error: unknown, depth: number): boolean {
  if (!isObject(error) || depth > CONNECTION_FAULT_MAX_DEPTH) return false;
  if (hasFaultCode(error.code) || hasFaultMessage(error.message)) return true;
  return wrapped(error).some((inner) => faultAt(inner, depth + 1));
}

/**
 * Whether `error` means Postgres could not be reached or dropped the connection (D3424): a refused, reset or timed-out
 * socket, a SQLSTATE of class 08, an operator shutdown (`57P01`–`57P03`), or node-postgres's own "connection
 * terminated" and pool timeout. It looks through TypeORM's `QueryFailedError.driverError`, `cause` chains and Node's
 * `AggregateError`. Anything else, a constraint violation or a refused statement among them, is not a connection fault.
 */
export function isConnectionFault(error: unknown): boolean {
  return faultAt(error, 0);
}
