import { RequestTenantScope, tenantOf } from '@cod/plugin-tenancy';
import { RECLAIM_EXCEEDS_WEEK, type TenantScope } from '@cod/shared';
import type { RequestContext } from '@vendure/core';
import { DISTRIBUTION_ERROR_CODES as C } from '../domain/constants';
import { DistributionRefusalError } from '../domain/errors';

/** What a shared zod schema offers a parser; distribution names no zod type (zod is `@cod/shared`'s dependency). */
interface BodySchema<T> {
  safeParse(
    input: unknown,
  ):
    | { readonly success: true; readonly data: T }
    | { readonly success: false; readonly error: { readonly issues: readonly { readonly message: string }[] } };
}

/**
 * Parses a request body with its shared schema (ADR 0017 §1).
 *
 * @throws {DistributionRefusalError} `reclaim-exceeds-week` when that is what the schema refused, else
 * `invalid-input`; neither echoes a value sent.
 */
export function parseBody<T>(schema: BodySchema<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (parsed.success) return parsed.data;
  const exceeds = parsed.error.issues.some((issue) => issue.message === RECLAIM_EXCEEDS_WEEK);
  throw new DistributionRefusalError(exceeds ? C.RECLAIM_EXCEEDS_WEEK : C.INVALID_INPUT);
}

/** The caller's business scope on `ctx`, taken from the tenant guard (never from the path or body, ADR 0002). */
export const scopeOf = (ctx: RequestContext): TenantScope => new RequestTenantScope(ctx, tenantOf(ctx).businessId);
