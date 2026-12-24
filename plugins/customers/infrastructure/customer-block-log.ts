import type { CustomerBlockView, TenantScope } from '@cod/shared';
import { Logger } from '@vendure/core';
import type { CustomerActivity } from '../application/ports/customers-api.port';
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

/** Logs a ban change that committed without its activity row, with everything the row held: ids, reason and counts. */
export function logBlockAuditFailure(
  scope: TenantScope,
  customerId: string,
  entry: CustomerActivity,
  error: unknown,
): void {
  const errorClass = error instanceof Error ? error.name : typeof error;
  const fields = {
    event: CUSTOMERS_LOG_EVENTS.blockAuditFailed,
    businessId: scope.businessId,
    customerId,
    action: entry.action,
    ...entry.diff,
    errorClass,
  };
  Logger.error(JSON.stringify(fields), LOG_CONTEXT);
}
