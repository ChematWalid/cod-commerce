import { isCountReason, type StockEntryKind } from '@cod/shared';
import { isLeftAlone, type Movement } from './movement-types';

export function entryKindOf(movement: Movement): StockEntryKind {
  if (!isLeftAlone(movement)) return 'units';
  if (movement.reason === 'entry_corrected') return 'shelf-unchanged';
  if (movement.reason === 'price_change') return 'price';
  if (movement.reason === 'received') return 'counted-none';
  return isCountReason(movement.reason) ? 'counted' : 'counted-since';
}
