import { isSnowflake } from '@cod/shared';
import type { z } from 'zod';
import { InvalidInputError } from '../domain/errors';

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Parses a request body or GraphQL input with its shared schema (ADR 0017 §1). A null field counts as absent: GraphQL
 * hands an unset optional argument as null.
 *
 * @throws {InvalidInputError} naming no value, so nothing sent is echoed.
 */
export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const fields = isPlainObject(input) ? Object.fromEntries(Object.entries(input).filter(([, v]) => v !== null)) : input;
  const parsed = schema.safeParse(fields);
  if (!parsed.success) throw new InvalidInputError();
  return parsed.data;
}

/** A route or argument id; `notFound` makes the error for text that can name no row, as for a row of none. */
export function idOf(input: unknown, notFound: () => Error): string {
  if (typeof input !== 'string' || !isSnowflake(input)) throw notFound();
  return input;
}
