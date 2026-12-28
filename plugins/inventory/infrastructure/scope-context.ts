import { requestContextOf } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import type { RequestContext } from '@vendure/core';

export function contextOf(scope: TenantScope): RequestContext {
  const ctx = requestContextOf(scope);
  if (ctx === undefined) throw new Error('An inventory scope carries no request context');
  return ctx;
}
