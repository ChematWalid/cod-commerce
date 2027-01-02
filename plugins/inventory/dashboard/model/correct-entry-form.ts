import type { StockEntryView } from '@cod/shared';
import { STOCK_KEYS } from '../constants';
import { typedNumberOf } from './numbers';

export type CorrectableEntry = StockEntryView & { readonly arrivedUnits: number };

export interface CorrectionReach {
  readonly activeStoreId: string | undefined;
  readonly held: ReadonlySet<string>;
}

export const isCorrectable = (
  entry: StockEntryView,
  { activeStoreId, held }: CorrectionReach,
): entry is CorrectableEntry =>
  entry.arrivedUnits !== undefined && entry.storeId === activeStoreId && held.has(STOCK_KEYS.adjust);

export type TypedUnits = { readonly units: number } | { readonly errorId: string };

export function typedUnitsOf(text: string, standing: number): TypedUnits {
  const units = typedNumberOf(text);
  if (typeof units !== 'number') return { errorId: 'inventory.units-came-invalid' };
  return units === standing ? { errorId: 'inventory.units-came-same' } : { units };
}
