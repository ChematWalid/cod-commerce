import type { CorrectedParcelEnd, TenantScope, UndoneReturn } from '@cod/shared';

export interface EndCorrection {
  readonly codOrderId: string;
  readonly storeId: string;
  readonly to: CorrectedParcelEnd;
}

export interface SettledCorrection extends EndCorrection {
  readonly endId: string;
  readonly reverseReturnIds: readonly string[];
  /** Null when the carrier corrected it. */
  readonly staff: { readonly actorId: number | null } | null;
}

/** The returns of an order whose parcel's end is corrected, in that transaction; the order and parcel rows are held. */
export interface CorrectedReturns {
  /** Locks the orders returns lock, then names the processed returns that never happened if the correction is right. */
  contradictedBy(tx: TenantScope, correction: EndCorrection): Promise<readonly UndoneReturn[]>;
  /** Whether only a person may say that this order's parcel ended otherwise: staff said what the buyer kept (D6613). */
  needsPerson(tx: TenantScope, order: Pick<EndCorrection, 'codOrderId' | 'storeId'>): Promise<boolean>;
  /** Called once the order stands as corrected: undoes what the correction contradicts. */
  settle(tx: TenantScope, correction: SettledCorrection): Promise<void>;
}

/** Where returns says how it follows a corrected end. */
export interface CorrectedReturnsRegistrar {
  register(returns: CorrectedReturns): void;
}
export const CORRECTED_RETURNS_REGISTRAR: unique symbol = Symbol('CorrectedReturnsRegistrar');
