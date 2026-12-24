import type { BusinessId, TenantScope } from '@cod/shared';
import type { ParcelRecord } from '../parcel';
import type { ShippedOrder } from './dispatch-job.port';

/** Which unconfirmed parcels to ask about again: last asked before `askedBefore`, failed after `since`. */
export interface UnconfirmedQuery {
  readonly askedBefore: Date;
  readonly since: Date;
  readonly limit: number;
}

/** The scope's parcels that failed while the carrier may have them (issue 662). */
export interface UnconfirmedParcels {
  /**
   * One account's, for a report of `numbers`: those a lookup found one of the numbers for, asked lately or not, then
   * those no number is known for, the longest unasked first. One known to have another number is left out.
   */
  unconfirmed(
    scope: TenantScope,
    carrierAccountId: string,
    query: UnconfirmedQuery & { readonly numbers: readonly string[] },
  ): Promise<readonly ParcelRecord[]>;
  /** Notes when the carrier was asked about one that stays failed; `found` is its number there, null: it has none. */
  asked(scope: TenantScope, id: string, at: Date, found?: string | null): Promise<void>;
}

/** Every business's unconfirmed parcels that are due, ids only, for the timed check. */
export interface DueUnconfirmed {
  unconfirmedDue(query: UnconfirmedQuery): Promise<readonly { readonly id: string; readonly businessId: BusinessId }[]>;
}

/** Where taking a parcel over reports; no call may throw or carry a buyer value. */
export interface TakeoverSignals {
  /** `outdated`: the carrier's parcel may be an older version of the order, so someone must check what it collects. */
  takenOver(
    parcel: {
      readonly parcelId: string;
      readonly businessId: string;
      readonly carrierAccountId: string;
      readonly system: string;
      readonly outdated: boolean;
    } & ShippedOrder,
  ): void;
  /** The timed check found a parcel of an older version of the order and left it for a person. */
  leftOutdated(parcel: { readonly parcelId: string; readonly businessId: string; readonly system: string }): void;
  takeoverFaulted(fault: { readonly parcelId: string; readonly businessId: string; readonly error: string }): void;
}
