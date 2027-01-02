import { formatAmount, type StockEntryView, type Words } from '@cod/shared';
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

export function correctionWordsOf(
  { quantity, arrivedUnits, correctedUnits }: StockEntryView,
  language: string,
): Words | null {
  if (correctedUnits !== undefined) {
    const id = correctedUnits < 0 ? 'inventory.entry-fewer-came' : 'inventory.entry-more-came';
    return { id, values: { count: formatAmount(Math.abs(correctedUnits), language) } };
  }
  if (arrivedUnits === undefined || arrivedUnits === quantity) return null;
  return { id: 'inventory.entry-came', values: { count: formatAmount(arrivedUnits, language) } };
}

export const recordedNowWordsOf = (units: number, language: string): Words => ({
  id: 'inventory.units-recorded-now',
  values: { count: formatAmount(units, language) },
});
