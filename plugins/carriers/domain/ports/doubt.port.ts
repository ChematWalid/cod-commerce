import type { DoubtAnswer, TenantScope, WasBackAtCount } from '@cod/shared';
import type { ParcelRecord } from '../parcel';
import type { ProductBack } from './dispatch-origins.port';

export type OrderOfParcel = Pick<ParcelRecord, 'codOrderId' | 'storeId'>;

export interface UnitsAsSent {
  stillHeld(scope: TenantScope, order: OrderOfParcel & { readonly fulfilmentId: string }): Promise<boolean>;
  leftByHand(scope: TenantScope, order: OrderOfParcel & { readonly fulfilmentId: string }): Promise<boolean>;
}

export interface HandledByHand {
  readonly answer: 'handledByHand';
  readonly areGoodsBack: boolean;
  readonly note: string | null;
  readonly atLastCount: readonly ProductBack[];
}

export interface GoodsSaid extends Pick<HandledByHand, 'areGoodsBack'> {
  readonly actorId: number | null;
  readonly wereBackAtCount: readonly WasBackAtCount[];
}

export type AnswerSaid = { readonly answer: Exclude<DoubtAnswer, 'handledByHand'> } | HandledByHand;

export interface DoubtJournal {
  answered(scope: TenantScope, order: OrderOfParcel, said: AnswerSaid): Promise<void>;
}

export interface FollowJournal {
  followedAfterHand(scope: TenantScope, order: OrderOfParcel): Promise<void>;
}

export interface ShortItems {
  of(scope: TenantScope, codOrderId: string): Promise<ReadonlySet<string>>;
}
