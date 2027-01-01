import type { TenantScope } from '@cod/shared';
import type { NewCollection } from '../collections/collection';

export type CollectionStep = 'record' | 'opening-balance' | 'undo';
export const COLLECTION_OUTCOMES = ['recorded', 'opening-balance', 'undone'] as const;
export type CollectionOutcome = (typeof COLLECTION_OUTCOMES)[number];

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

export type VoidedEndEffect = 'delivery.released' | 'return_fee.reversed';

export interface VoidedEndFacts {
  readonly endId: string;
  readonly parcelId: string;
  readonly codOrderId: string;
  readonly carrierAccountId: string;
}

export interface CollectionSignals {
  traced<T extends { readonly isNew: boolean }>(
    tx: TenantScope,
    step: CollectionStep,
    work: () => Promise<T>,
  ): Promise<T>;
  done(tx: TenantScope, outcome: CollectionOutcome, facts: CollectionFacts): Promise<void>;
  heldChanged(scope: TenantScope, carrierAccountId: string): void;
  endVoided(tx: TenantScope, effect: VoidedEndEffect, facts: VoidedEndFacts): Promise<void>;
}
