import type {
  ActivityAction,
  ActivityEntityType,
  BlockCancelPolicy,
  CancelOrderRequest,
  ImportFormat,
  TenantScope,
} from '@cod/shared';
import type { CustomerExportCell } from '../../domain/customer-export';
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
  /** The business's customer `id`; null for an unknown or another business's id. */
  findById(scope: TenantScope, id: string): Promise<CustomerRecord | null>;
  /** The ban columns, id and stores of the business's customers among `phones`. */
  standingsOf(
    scope: TenantScope,
    phones: readonly string[],
  ): Promise<readonly Pick<CustomerRecord, 'id' | 'phoneE164' | 'isBanned' | 'banReason' | 'storeIds'>[]>;
  /** Sets the customer's note; false when the business has no customer `id`. */
  writeNote(scope: TenantScope, id: string, internalNote: string): Promise<boolean>;
}

/** Where the caller reads orders (D4703): the order list's reach (`codOrderScopeOf`). */
export interface OrderReachPort {
  /** The stores on which the caller sees every order; assigned-only stores are left out. */
  fullStoresOf(scope: TenantScope): Promise<readonly string[]>;
}

/** Order-ops' cancel for a customer block (D4705), in the caller's `orders.cancel` reach. */
export interface OrderCancellerPort {
  /** The stores where the caller may cancel every order. */
  cancelStoresOf(scope: TenantScope): Promise<readonly string[]>;
  /** The live cancel reasons and whether one is required. */
  cancelPolicyOf(scope: TenantScope): Promise<BlockCancelPolicy>;
  /** Refuses a reason or note the cancels would refuse. @throws BlockCancelRefusedError */
  check(scope: TenantScope, request: CancelOrderRequest): Promise<void>;
  /** Cancels the order in its own transaction. @throws order-ops' refusals */
  cancelForBlock(scope: TenantScope, codOrderId: string, request: CancelOrderRequest): Promise<void>;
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

/** A written export file and how it downloads. */
export interface CustomerExportFile {
  readonly bytes: Uint8Array;
  readonly contentType: string;
  /** Without the dot. */
  readonly extension: string;
}

/** Writes the export in a format, every text cell guarded against formulas (D2209, D4208). */
export interface CustomerExportFilesPort {
  write(
    format: ImportFormat,
    header: readonly string[],
    rows: readonly (readonly CustomerExportCell[])[],
  ): Promise<CustomerExportFile>;
}

/** Injection tokens of the ports above. */
export const CUSTOMER_READS: unique symbol = Symbol('CustomerReadStore');
export const CUSTOMER_ACTIVITY: unique symbol = Symbol('CustomerActivityPort');
export const CUSTOMER_EXPORT_FILES: unique symbol = Symbol('CustomerExportFilesPort');
export const ORDER_REACH: unique symbol = Symbol('CustomersOrderReach');
export const ORDER_CANCELS: unique symbol = Symbol('CustomersOrderCanceller');
