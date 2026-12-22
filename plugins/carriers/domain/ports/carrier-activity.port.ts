import type { ACTIVITY_ACTIONS, TenantScope } from '@cod/shared';

type Actions = typeof ACTIVITY_ACTIONS;

/** One account write as the business activity log records it: names of fields, never a value. */
export interface CarrierActivity {
  readonly action:
    | Actions['CARRIER_ACCOUNT_CONNECTED']
    | Actions['CARRIER_ACCOUNT_UPDATED']
    | Actions['CARRIER_REFUND_RATES_UPDATED']
    | Actions['CARRIER_ACCOUNT_DELETED'];
  readonly summary: string;
  readonly entityId: string;
  readonly diff: { readonly system: string; readonly name: string; readonly changedFields?: readonly string[] };
}

/** The business activity log, written in the scope's transaction: the row commits with the write. */
export interface CarrierActivityLog {
  record(scope: TenantScope, activity: CarrierActivity): Promise<void>;
}

/** Counts a saved change of an account, after its commit. */
export interface CarrierAccountSignals {
  accountChanged(change: {
    readonly action: 'connected' | 'updated' | 'refund_rates' | 'deleted';
    /** The catalogue key. */
    readonly system: string;
  }): void;
}
