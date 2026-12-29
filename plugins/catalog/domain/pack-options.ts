import type { CoreId } from './core-id';

export interface PackOptionPosition {
  readonly productId: CoreId;
  readonly quantity: number;
  readonly variantId: CoreId | null;
}

export interface PackVariantOptions {
  readonly packVariantId: CoreId;
  readonly positions: readonly PackOptionPosition[];
}
