import type { BusinessId, TenantScope } from '@cod/shared';
import type { ParcelRecord } from '../parcel';
import type { ShippedOrder } from './dispatch-job.port';

export type CarrierWord = 'answered' | 'silent';

/** Which unconfirmed parcels to ask about again: last asked before `askedBefore`, failed after `since`. */
export interface UnconfirmedQuery {
  readonly askedBefore: Date;
  readonly since: Date;
  readonly limit: number;
  /** One the carrier said it does not have, `settledAfterMs` after its create, waits until it answered this long ago. */
  readonly noneAnsweredBefore: Date;
  readonly settledAfterMs: number;
}

/** The scope's parcels that failed while the carrier may have them (issue 662). */
export interface UnconfirmedParcels {
  /**
   * One account's, for a report of `numbers`, not answered about since `answeredBefore`: those a lookup found one of
   * the numbers for, then those no number is known for, the longest unasked first. One asked since `askedBefore` is
   * left out, unless it has one of the numbers and that asking was answered; so is one known to have another number.
   */
  unconfirmed(
    scope: TenantScope,
    carrierAccountId: string,
    query: UnconfirmedQuery & { readonly numbers: readonly string[]; readonly answeredBefore?: Date },
  ): Promise<readonly ParcelRecord[]>;
  /** Which of the numbers a member already dealt with by hand. */
  handledAmong(scope: TenantScope, carrierAccountId: string, numbers: readonly string[]): Promise<readonly string[]>;
  asked(scope: TenantScope, id: string, at: Date, word: CarrierWord): Promise<void>;
  lookupsUnansweredSince(scope: TenantScope, carrierAccountId: string, since: Date): Promise<number>;
}

/** Every business's unconfirmed parcels that are due, ids only, for the timed check; the accounts take turns. */
export interface DueUnconfirmed {
  unconfirmedDue(query: UnconfirmedQuery): Promise<readonly { readonly id: string; readonly businessId: BusinessId }[]>;
}

export interface DoubtEnd {
  readonly parcelId: string;
  readonly codOrderId: string;
  readonly businessId: string;
  readonly system: string;
  readonly result: 'none' | 'not_adopted' | 'own_order' | 'member' | 'handled_by_hand';
  readonly ownOrderId?: string;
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
  doubtEnded(parcel: DoubtEnd): void;
  ownOrder<T>(work: () => Promise<T>): Promise<T>;
  takeoverFaulted(fault: { readonly parcelId: string; readonly businessId: string; readonly error: string }): void;
}
