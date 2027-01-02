import { isCountedAfter } from './locations/shelf-counts';
import { leftAlone, type Movement } from './movement-types';
import type { BucketCounts } from './ports/movement-recorder.port';
import type { StockEntry } from './ports/stock-entries.port';

export interface TypedEntry {
  readonly entry: Pick<StockEntry, 'quantity' | 'locationId' | 'shelfCounts'>;
  readonly corrected: number;
  readonly units: number;
  readonly counts: BucketCounts | null;
}

export interface EntryCorrection {
  readonly movement: Movement;
  readonly correctedUnits: number;
}

export function correctionOf({ entry, corrected, units, counts }: TypedEntry): EntryCorrection | null {
  const correctedUnits = units - (entry.quantity + corrected);
  if (correctedUnits === 0) return null;
  const isShelfLeftAlone =
    counts === null || isCountedAfter(counts.lastShelfCounts, entry.locationId, entry.shelfCounts);
  if (isShelfLeftAlone) return { movement: leftAlone('entry_corrected', 'shelf'), correctedUnits };
  const direction = correctedUnits > 0 ? 'in' : 'out';
  const quantity = Math.abs(correctedUnits);
  return { movement: { reason: 'entry_corrected', bucket: 'shelf', direction, quantity }, correctedUnits };
}
