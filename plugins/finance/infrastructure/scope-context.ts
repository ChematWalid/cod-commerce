import { requestContextOf } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import type { RequestContext } from '@vendure/core';
import { FinanceTransactionRequiredError } from '../domain/errors';

export function contextOf(scope: TenantScope): RequestContext {
  const ctx = requestContextOf(scope);
  if (ctx === undefined) throw new FinanceTransactionRequiredError();
  return ctx;
}
