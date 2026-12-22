import { type ErrorFields, findWrappedError } from '@cod/shared';
import {
  CONNECTION_EXCEPTION_SQLSTATE_CLASS,
  CONNECTION_FAULT_MESSAGE_PREFIXES,
  CONNECTION_FAULT_SOCKET_CODES,
  CONNECTION_FAULT_SQLSTATES,
  TRANSIENT_FAULT_SQLSTATES,
} from './spool-constants';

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

const isFault = ({ code, message }: ErrorFields): boolean => hasFaultCode(code) || hasFaultMessage(message);
const isTransient = ({ code }: ErrorFields): boolean =>
  typeof code === 'string' && TRANSIENT_FAULT_SQLSTATES.includes(code);

/**
 * Whether `error` means Postgres could not be reached or dropped the connection (D3424): a refused, reset or timed-out
 * socket, a SQLSTATE of class 08, an operator shutdown (`57P01`–`57P03`), or node-postgres's own "connection
 * terminated" and pool timeout. It looks through TypeORM's `QueryFailedError.driverError`, `cause` chains and Node's
 * `AggregateError`. Anything else, a constraint violation or a refused statement among them, is not a connection fault.
 */
export function isConnectionFault(error: unknown): boolean {
  return findWrappedError(error, isFault) !== undefined;
}

/**
 * Whether `error` is a statement Postgres refused for now but would run on a retry (D3488): a lock or statement
 * timeout, a deadlock or a serialization failure, looked for through the same wrappers as {@link isConnectionFault}.
 */
export function isTransientFault(error: unknown): boolean {
  return findWrappedError(error, isTransient) !== undefined;
}
