import type { TenantScope } from '@cod/shared';
import type { NewCollection } from '../collections/collection';

export type CollectionStep = 'record' | 'openingBalance' | 'undo';
export type CollectionOutcome = 'recorded' | 'opening-balance' | 'undone';

export interface CollectionEvents {
  recorded(tx: TenantScope, collectionId: string, collection: NewCollection): Promise<void>;
}

export interface CollectionFacts {
  readonly collectionId: string;
  readonly carrierAccountId: string;
  readonly walletId: string | null;
  readonly orderCount: number;
  readonly receivedAmount: number;
  readonly difference: number;
}

export interface CollectionSignals {
  traced<T>(step: CollectionStep, work: () => Promise<T>): Promise<T>;
  done(tx: TenantScope, outcome: CollectionOutcome, facts: CollectionFacts): Promise<void>;
  parcelEndUnknown(scope: TenantScope, codOrderId: string): void;
  heldChanged(scope: TenantScope, carrierAccountId: string): void;
}
