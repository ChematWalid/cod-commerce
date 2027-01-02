import { assertShelfHolds } from '../domain/adjustment';
import { correctionOf, type EntryCorrection } from '../domain/entry-correction';
import { StockEntryNotFoundError } from '../domain/errors';
import { isLeftAlone } from '../domain/movement-types';
import type { StockCaller, StockDeskPorts, StockRequest } from '../domain/ports/stock-desk.port';
import type { StockEntries, StockEntry, StockEntryKey } from '../domain/ports/stock-entries.port';
import { type CountedPorts, countsNow } from './counts-now';
import type { MovementRecorder } from './movement-recorder.service';
import { isRepeated } from './repeated-request';
import type { StockItemWriter } from './stock-item-writer';

export interface CorrectEntryPorts extends Pick<StockDeskPorts, 'requests' | 'places'> {
  readonly shelf: CountedPorts['shelf'] & Pick<StockDeskPorts['shelf'], 'lock'>;
  readonly items: CountedPorts['items'];
  readonly entries: StockEntries;
  readonly recorder: Pick<MovementRecorder, 'record'>;
  readonly writer: Pick<StockItemWriter, 'adjusted'>;
  readonly now: () => Date;
}

export interface UnitsThatCame {
  readonly units: number;
}

const laterOf = (one: Date, other: Date): Date => (one > other ? one : other);

export class CorrectEntryService {
  constructor(private readonly ports: CorrectEntryPorts) {}

  async correct(caller: StockCaller, key: StockEntryKey, units: number, request: StockRequest): Promise<UnitsThatCame> {
    const isAnswered = await isRepeated(this.ports, caller, request);
    const entry = await this.ports.entries.find(caller, key);
    if (entry === null) throw new StockEntryNotFoundError();
    if (isAnswered) return { units: entry.quantity + (await this.correctedSoFar(caller, entry)) };

    await this.ports.shelf.lock(caller.scope, [entry.variantId]);
    const corrected = await this.correctedSoFar(caller, entry);
    const counts = await countsNow(this.ports, caller.scope, entry);
    const correction = correctionOf({ entry, corrected, units, counts });
    if (correction !== null) await this.record(caller, entry, correction);
    return { units };
  }

  private async correctedSoFar({ scope }: StockCaller, entry: StockEntry): Promise<number> {
    return (await this.ports.entries.correctedUnitsOf(scope, [entry])).get(entry.id) ?? 0;
  }

  private async record(
    caller: StockCaller,
    entry: StockEntry,
    { movement, correctedUnits }: EntryCorrection,
  ): Promise<void> {
    const { id: movementId, recordedAt, storeId, variantId, name, sku, unitCost, isAlreadyPaid, locationId } = entry;
    if (!isLeftAlone(movement)) await this.assertCanMove(caller, entry, correctedUnits);
    await this.ports.recorder.record(caller.scope, {
      ...movement,
      item: { storeId, variantId, name, sku },
      unitCost,
      links: { locationId },
      corrects: { movementId, recordedAt, units: correctedUnits, isAlreadyPaid },
      actorId: caller.actorId,
      recordedAt: laterOf(this.ports.now(), recordedAt),
    });
    await this.ports.writer.adjusted(caller, { variantId, name }, movement.reason);
  }

  private async assertCanMove(
    caller: StockCaller,
    { variantId, locationId }: StockEntry,
    correctedUnits: number,
  ): Promise<void> {
    await this.ports.places.openAt(caller, locationId);
    const units = await this.ports.places.unitsAt(caller, [variantId], locationId);
    assertShelfHolds(units.get(variantId) ?? 0, correctedUnits);
  }
}
