import { type HeldReleasedView, type HoldReleaseResult, SPAM_ERROR_CODES } from '@cod/shared';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { z } from 'zod';
import { SpamBusinessRefusedError, SpamStoreRefusedError } from '../domain/errors';

/**
 * The one error mapping of the spam REST API (§3a.8): input that fails its schema is 400 with the field paths (never
 * the values), a store or business the caller holds no grant on is 403, an unknown hold or row is 404. Anything else
 * is a fault, left to Nest's handler (logged, a bare 500).
 */
export function parsed<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const fields = result.error.issues.map((issue) => issue.path.join('.'));
  throw new BadRequestException({ code: SPAM_ERROR_CODES.INVALID_INPUT, fields });
}

/** Runs a handler body, turning the spam refusals into 403. */
export async function spamCall<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error: unknown) {
    if (error instanceof SpamStoreRefusedError || error instanceof SpamBusinessRefusedError) {
      throw new ForbiddenException({ code: error.code });
    }
    throw error;
  }
}

/** A 404 for a row the caller's business and stores do not hold. */
export const notFound = (code: string): NotFoundException => new NotFoundException({ code });

/**
 * The answer of "Not spam" (D4507): the order and its number; 404 for a hold the caller cannot reach, 409 for one
 * a concurrent review handled, or one that cannot be placed now (with why, the hold stays).
 */
export function releasedOf(result: HoldReleaseResult): HeldReleasedView {
  switch (result.kind) {
    case 'released':
      return { codOrderId: result.codOrderId, orderNumber: result.orderNumber };
    case 'not_found':
      throw notFound(SPAM_ERROR_CODES.HOLD_NOT_FOUND);
    case 'already_handled':
      throw new ConflictException({ code: SPAM_ERROR_CODES.HOLD_ALREADY_HANDLED });
    case 'unavailable':
      throw new ConflictException({ code: SPAM_ERROR_CODES.HOLD_UNAVAILABLE, reason: result.reason });
  }
}
