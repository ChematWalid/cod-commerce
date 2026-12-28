import type { StoreScope } from '../store-scope';
import type { OperationContext } from './operation-context.port';

/** A variant that may fill a place of a pack. */
export interface PackChoice {
  readonly variantId: string;
}

/** One place of a pack: a pinned variant, or an open one the buyer fills from `choices`. */
export interface PackPosition {
  readonly productId: string;
  readonly quantity: number;
  readonly isOpen: boolean;
  readonly choices: readonly PackChoice[];
}

/** The positions of every pack among the asked variants, by variant id; an empty list when it cannot be packed. */
export type PacksByVariant = ReadonlyMap<string, readonly PackPosition[]>;

export interface PackOptionsPort {
  of(ctx: OperationContext, scope: StoreScope, variantIds: readonly string[]): Promise<PacksByVariant>;
}
