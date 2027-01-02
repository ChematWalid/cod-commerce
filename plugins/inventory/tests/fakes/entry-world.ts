import { CorrectEntryService } from '../../application/correct-entry.service';
import type { StockEntries } from '../../domain/ports/stock-entries.port';
import type { StockRequest } from '../../domain/ports/stock-desk.port';
import { wholeCounts } from './bucket-counts';
import { CALLER, StockWorld } from './stock-world';

export class EntryWorld extends StockWorld {
  now = new Date(0);
  private readonly entries: StockEntries = {
    find: (_store, { id }) => {
      const entry = this.movements.find((movement) => movement.id === id && movement.reason === 'received');
      if (entry === undefined) return Promise.resolve(null);
      const { item, quantity, unitCost, isAlreadyPaid, recordedAt, shelfCounts, links } = entry;
      const place = { locationId: links.locationId ?? '', shelfCounts: shelfCounts ?? 0 };
      return Promise.resolve({ ...item, ...place, id, recordedAt, quantity, unitCost, isAlreadyPaid });
    },
    correctedUnitsOf: (_scope, entries) =>
      Promise.resolve(new Map(entries.map(({ id }) => [id, this.correctedUnitsOf(id)]))),
  };
  private readonly correcting = new CorrectEntryService({
    ...this.ports,
    items: { countsOf: (_scope, { variantId }) => Promise.resolve(wholeCounts(this.itemOf(variantId).shelfCounts)) },
    entries: this.entries,
    recorder: this.movementRecorder,
    writer: this.writer,
    now: () => this.now,
  });
  private requestCount = 0;

  correct(id: string, units: number, request = this.another()): Promise<{ readonly units: number }> {
    return this.correcting.correct(CALLER, { id, recordedAt: new Date(0) }, units, request);
  }

  private another(): StockRequest {
    this.requestCount += 1;
    return { key: `correction ${String(this.requestCount)}`, target: 'entry', body: {} };
  }

  private correctedUnitsOf(id: string): number {
    const units = this.movements.flatMap(({ corrects }) => (corrects?.movementId === id ? [corrects.units] : []));
    return units.reduce((sum, each) => sum + each, 0);
  }
}
