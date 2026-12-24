import { isUniqueViolation } from '@cod/plugin-tenancy';
import type { DomainError } from '@cod/shared';

/**
 * Awaits `write`, turning a unique-index refusal into the domain error `toError` makes, so the raw driver error (which
 * names the constraint) never reaches an API; any other failure is rethrown unchanged.
 */
export async function onUniqueViolation<T>(write: Promise<T>, toError: () => DomainError): Promise<T> {
  try {
    return await write;
  } catch (error: unknown) {
    if (isUniqueViolation(error)) throw toError();
    throw error;
  }
}
