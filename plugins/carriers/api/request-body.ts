import { RequestTenantScope, tenantOf } from '@cod/plugin-tenancy';
import { CARRIER_ACCOUNT_ERROR_CODES, type TenantScope } from '@cod/shared';
import type { RequestContext } from '@vendure/core';
import type { ZodType } from 'zod';
import { CarrierAccountRefusalError } from '../domain/errors';

/**
 * Parses a request body with its shared schema (ADR 0017 §1).
 *
 * @throws {CarrierAccountRefusalError} `invalid-input`; zod's issues are dropped, since a body may hold credentials.
 */
export function parseBody<T>(schema: ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new CarrierAccountRefusalError(CARRIER_ACCOUNT_ERROR_CODES.INVALID_INPUT);
  return parsed.data;
}

/** The caller's business scope on `ctx`, taken from the tenant guard (never from the path or body, ADR 0002). */
export const scopeOf = (ctx: RequestContext): TenantScope => new RequestTenantScope(ctx, tenantOf(ctx).businessId);
