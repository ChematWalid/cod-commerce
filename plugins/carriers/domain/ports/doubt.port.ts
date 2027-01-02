import type { DoubtAnswer, TenantScope } from '@cod/shared';
import type { ParcelRecord } from '../parcel';

export type OrderOfParcel = Pick<ParcelRecord, 'codOrderId' | 'storeId'>;

export interface UnitsAsSent {
  stillHeld(scope: TenantScope, order: OrderOfParcel & { readonly fulfilmentId: string }): Promise<boolean>;
  leftByHand(scope: TenantScope, order: OrderOfParcel & { readonly fulfilmentId: string }): Promise<boolean>;
}

export interface DoubtJournal {
  answered(scope: TenantScope, order: OrderOfParcel, answer: DoubtAnswer): Promise<void>;
}

export interface FollowJournal {
  followedAfterHand(scope: TenantScope, order: OrderOfParcel): Promise<void>;
}

export interface ShortItems {
  of(scope: TenantScope, codOrderId: string): Promise<ReadonlySet<string>>;
}
