import type { DomainError } from '@cod/shared';
import { QueryFailedError } from 'typeorm';

/** Postgres' code for a unique violation. */
const UNIQUE_VIOLATION = '23505';

/**
 * Awaits `write`, turning a unique-index refusal into the domain error `toError` makes, so the driver error (which
 * names the constraint) never reaches an API; any other failure is rethrown unchanged.
 */
export async function onUniqueViolation<T>(write: Promise<T>, toError: () => DomainError): Promise<T> {
  try {
    return await write;
  } catch (error: unknown) {
    const code = error instanceof QueryFailedError ? (error.driverError as { code?: unknown }).code : undefined;
    if (code === UNIQUE_VIOLATION) throw toError();
    throw error;
  }
}
