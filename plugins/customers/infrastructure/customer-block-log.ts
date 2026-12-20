import type { CustomerBlockView, TenantScope } from '@cod/shared';
import { Logger } from '@vendure/core';
import { CUSTOMERS_LOG_EVENTS } from '../domain/constants';

const LOG_CONTEXT = 'CustomerBlock';

/** Logs a block's counts by ids only, never the phone. */
export function logBlocked(scope: TenantScope, customerId: string, outcome: CustomerBlockView): void {
  const fields = { event: CUSTOMERS_LOG_EVENTS.blockDone, businessId: scope.businessId, customerId, ...outcome };
  Logger.info(JSON.stringify(fields), LOG_CONTEXT);
}

/** Logs an unshipped order a block could not cancel, by its id and error class, never the error's message. */
export function logBlockCancelFailure(scope: TenantScope, codOrderId: string, error: unknown): void {
  const errorClass = error instanceof Error ? error.name : typeof error;
  const fields = {
    event: CUSTOMERS_LOG_EVENTS.blockCancelFailed,
    businessId: scope.businessId,
    codOrderId,
    errorClass,
  };
  Logger.warn(JSON.stringify(fields), LOG_CONTEXT);
}
