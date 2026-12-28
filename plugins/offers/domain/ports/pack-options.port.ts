import type { StoreScope } from '../store-scope';
import type { OperationContext } from './operation-context.port';

export interface PackChoice {
  readonly variantId: string;
}

export interface PackPosition {
  readonly productId: string;
  readonly quantity: number;
  readonly isOpen: boolean;
  readonly choices: readonly PackChoice[];
}

export type PacksByVariant = ReadonlyMap<string, readonly PackPosition[]>;

export interface PackOptionsPort {
  of(ctx: OperationContext, scope: StoreScope, variantIds: readonly string[]): Promise<PacksByVariant>;
}
