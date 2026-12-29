import type { ProductSaleState } from '../../domain/sold-out';

export const aSaleState = (overrides: Partial<ProductSaleState>): ProductSaleState => ({
  isPack: false,
  countedFromStock: false,
  isSwitchedOff: false,
  soldOut: false,
  unitsLeft: new Map(),
  shortPacks: new Set(),
  stoppedPacks: new Set(),
  ...overrides,
});
