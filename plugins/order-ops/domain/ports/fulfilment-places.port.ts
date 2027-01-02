import type { TenantScope } from '@cod/shared';

export interface FulfilmentStore {
  readonly scope: TenantScope;
  readonly storeId: string;
}

export interface FulfilmentOrigin {
  /** The stock location the goods leave from; null is the store's default. */
  readonly originId: string | null;
  readonly isAtCarrier: boolean;
}

export interface LeavingGoods extends FulfilmentOrigin {
  readonly units: ReadonlyMap<string, number>;
  /** The open fulfilment that has the units already, if any. */
  readonly fulfilmentId: string | null;
}

/** The stock locations goods leave from, asked and told in the transaction of the sale, under its stock lock. */
export interface FulfilmentPlaces {
  isShortAt(store: FulfilmentStore, goods: LeavingGoods): Promise<boolean>;
  /** Follows a sale or a cancellation of the fulfilment. Throws when the origin lacks the units. */
  take(store: FulfilmentStore, fulfilmentId: string, origin: FulfilmentOrigin): Promise<void>;
  /** Moves the units of an open fulfilment to another origin; what its sale chose stays. Throws like {@link take}. */
  changeOrigin(store: FulfilmentStore, fulfilmentId: string, origin: FulfilmentOrigin): Promise<void>;
}

export interface FulfilmentPlacesRegistrar {
  register(places: FulfilmentPlaces): void;
}
