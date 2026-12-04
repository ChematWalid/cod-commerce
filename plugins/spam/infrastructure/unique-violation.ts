import { QueryFailedError } from 'typeorm';

/** Postgres' unique-violation code. */
const UNIQUE_VIOLATION = '23505';

/** True when a unique index refused the write: a concurrent writer added the same entry first. */
export const isUniqueViolation = (error: unknown): boolean =>
  error instanceof QueryFailedError && (error.driverError as { code?: unknown }).code === UNIQUE_VIOLATION;
