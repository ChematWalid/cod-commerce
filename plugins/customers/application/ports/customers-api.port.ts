import type { ActivityAction, ActivityEntityType, TenantScope } from '@cod/shared';
import type { CustomerQuery, CustomerRecord } from '../../domain/customer-record';

/** One page of customers and how many match. */
export interface CustomerRows {
  readonly rows: readonly CustomerRecord[];
  readonly total: number;
}

/** The `cod_customer` reads of the list, export and detail; every call names the scope's business only. */
export interface CustomerReadStore {
  /** `limit` customers matching `query` after the first `offset`, and how many match in all. */
  page(scope: TenantScope, query: CustomerQuery, offset: number, limit: number): Promise<CustomerRows>;
}

/** An activity row a customers write or export records; the diff names counts and fields, never a buyer's data. */
export interface CustomerActivity {
  readonly action: ActivityAction;
  readonly entityType: ActivityEntityType;
  readonly entityId: string;
  readonly summary: string;
  readonly diff: Readonly<Record<string, string | number | boolean | readonly string[]>>;
}

/** rbac's activity log, with the request's actor and origin. */
export interface CustomerActivityPort {
  record(scope: TenantScope, activity: CustomerActivity): Promise<void>;
}

/** Injection tokens of the ports above. */
export const CUSTOMER_READS: unique symbol = Symbol('CustomerReadStore');
export const CUSTOMER_ACTIVITY: unique symbol = Symbol('CustomerActivityPort');
