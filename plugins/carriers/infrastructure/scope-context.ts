import { requestContextOf } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import type { RequestContext } from '@vendure/core';

/** A scope without a request context: every carriers caller hands one, so this is a wiring fault. */
export class CarrierScopeWithoutContextError extends Error {
  constructor() {
    super('A carriers scope carries no request context');
    this.name = 'CarrierScopeWithoutContextError';
  }
}

/** The request context `scope` carries. */
export function contextOf(scope: TenantScope): RequestContext {
  const ctx = requestContextOf(scope);
  if (ctx === undefined) throw new CarrierScopeWithoutContextError();
  return ctx;
}
