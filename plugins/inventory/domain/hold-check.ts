import { DomainError } from '@cod/shared';

export interface CheckedStore {
  readonly businessId: string;
  readonly storeId: string;
}

export interface HoldFigures {
  readonly variantId: string;
  readonly allocated: number;
  readonly owed: number;
}

export type HoldMismatch = CheckedStore & HoldFigures;

export const holdMismatchesOf = (store: CheckedStore, figures: readonly HoldFigures[]): HoldMismatch[] =>
  figures.filter(({ allocated, owed }) => allocated !== owed).map((figure) => ({ ...store, ...figure }));

export class HoldCheckIncompleteError extends DomainError {
  readonly code = 'inventory.hold-check-incomplete';

  constructor(unreadStores: number) {
    super(`The held units of ${String(unreadStores)} stores could not be read`);
  }
}

export class HoldCheckTooLongError extends DomainError {
  readonly code = 'inventory.hold-check-too-long';

  constructor(checkedStores: number) {
    super(`The hold check ran out of time after ${String(checkedStores)} stores`);
  }
}
