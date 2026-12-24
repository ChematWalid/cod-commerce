import { QueryFailedError } from 'typeorm';

/** Postgres' code for a unique violation. */
const UNIQUE_VIOLATION = '23505';

/** Whether `error` is Postgres refusing a row that breaks a unique index. */
export const isUniqueViolation = (error: unknown): boolean =>
  error instanceof QueryFailedError && (error.driverError as { code?: unknown }).code === UNIQUE_VIOLATION;
