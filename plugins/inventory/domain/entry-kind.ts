import { isCountReason, type StockEntryKind } from '@cod/shared';
import { isLeftAlone, type Movement } from './movement-types';

export function entryKindOf(movement: Movement): StockEntryKind {
  if (!isLeftAlone(movement)) return 'units';
  if (movement.reason === 'entry_corrected') return 'left-as-it-was';
  if (movement.reason === 'price_change') return 'price';
  return movement.reason === 'received' || isCountReason(movement.reason) ? 'counted-none' : 'counted-since';
}
