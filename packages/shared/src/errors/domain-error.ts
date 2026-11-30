/**
 * Base class of every typed domain error. Each API surface maps errors by their stable `code`.
 */
export abstract class DomainError extends Error {
  /** Stable, machine-readable identifier, e.g. `tenancy.invalid-business-id`. */
  abstract readonly code: string;

  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

/**
 * What a stored row keeps of a failure: the error class and its domain code, cut to `maxLength`. Never the message,
 * which can quote a payload or a personal value (D105).
 */
export function describeFailure(error: unknown, maxLength: number): string {
  const kind = error instanceof Error ? error.constructor.name : typeof error;
  const code = error instanceof DomainError ? error.code : 'unexpected';
  return `${kind} (${code})`.slice(0, maxLength);
}
