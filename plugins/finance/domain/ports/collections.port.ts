import type { TenantScope } from '@cod/shared';
import type { Collection, NewCollection } from '../collections/collection';

export interface CarrierRecap {
  readonly carrierAccountId: string;
  readonly receivedSince: number;
  readonly latest: Pick<Collection, 'id' | 'createdAt' | 'receivedAmount'> | null;
}

export interface CollectionsPage {
  readonly rows: readonly Collection[];
  readonly nextAfterId: string | null;
}

export interface CollectionUndoing {
  readonly id: string;
  readonly at: Date;
  readonly actorId?: number;
  readonly note: string;
}

export interface Collections {
  insert(tx: TenantScope, collection: NewCollection): Promise<string>;
  find(scope: TenantScope, id: string): Promise<Collection | null>;
  lock(tx: TenantScope, id: string): Promise<Collection | null>;
  newestFirst(
    scope: TenantScope,
    window: { readonly afterId?: string; readonly limit: number },
  ): Promise<CollectionsPage>;
  recapByCarrier(scope: TenantScope, since: Date): Promise<readonly CarrierRecap[]>;
  hasOpeningBalance(scope: TenantScope, carrierAccountId: string): Promise<boolean>;
  standingOrderIds(scope: TenantScope, collectionId: string): Promise<readonly string[]>;
  undo(tx: TenantScope, undoing: CollectionUndoing): Promise<void>;
}
