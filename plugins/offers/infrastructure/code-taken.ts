import { isUniqueViolation } from '@cod/plugin-tenancy';
import type { DomainError } from '@cod/shared';
import { CodeTakenError } from '../domain/errors';

/**
 * Awaits `write`, turning a unique-index refusal into the domain error `toError` makes, so the raw driver error (which
 * names the constraint) never reaches an API; any other failure is rethrown unchanged.
 */
async function onUniqueViolation<T>(write: Promise<T>, toError: () => DomainError): Promise<T> {
  try {
    return await write;
  } catch (error: unknown) {
    if (isUniqueViolation(error)) throw toError();
    throw error;
  }
}

/**
 * Awaits a code write, turning the `(businessId, storeId, code)` index's refusal into {@link CodeTakenError} (D2406):
 * the index decides, whatever offer of the store holds the code. It is the only unique index a code write can break;
 * the id is a fresh snowflake.
 */
export function translateCodeTaken<T>(write: Promise<T>): Promise<T> {
  return onUniqueViolation(write, () => new CodeTakenError());
}
