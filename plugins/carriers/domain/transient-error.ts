import { LOCK_CONFLICT_SQLSTATES } from '@cod/shared';

/** Postgres' connection, resource and shutdown classes, and a socket's own codes. */
const TRANSIENT_CODE = /^(?:08|53|57)[0-9A-Z]{3}$|^E(?:CONNREFUSED|CONNRESET|TIMEDOUT|PIPE|HOSTUNREACH|AI_AGAIN)$/;
/** What the driver says, with no code, of a connection it lost or could not get. */
const TRANSIENT_MESSAGE = /connection terminated|timeout exceeded when trying to connect/i;

/** Whether a later try may well succeed: the database was away or busy, so the failure says nothing of the parcel. */
export function isTransientError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const { code, driverError } = error as Error & { code?: unknown; driverError?: { code?: unknown } };
  const found = driverError?.code ?? code;
  if (typeof found === 'string' && (LOCK_CONFLICT_SQLSTATES.includes(found) || TRANSIENT_CODE.test(found))) return true;
  return TRANSIENT_MESSAGE.test(error.message);
}
