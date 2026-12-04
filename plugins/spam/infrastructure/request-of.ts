import { requestContextOf } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import type { RequestContext } from '@vendure/core';

/**
 * The request context a spam scope carries. Every spam use case runs for an API request or an outbox delivery, both
 * of which hand a `RequestTenantScope`; a bare scope is a wiring fault.
 */
export function requestOf(scope: TenantScope): RequestContext {
  const ctx = requestContextOf(scope);
  if (ctx === undefined) throw new Error('A spam scope carries no request context');
  return ctx;
}
