import { StockTransactionRequiredError } from '../../domain/errors';
import { isPurchase } from '../../domain/movement';
import { countsAfter, hasBecomeLow, type Packaging } from '../../domain/packaging/packaging';
import type { MovementEvents, MovementJournal } from '../../domain/ports/movement-recorder.port';
import type { PackagingMovement, Packagings, PackagingTelemetry } from '../../domain/ports/packaging.port';
import type { StoreScope } from '../../domain/ports/stock-desk.port';

export interface PackagingRecorderPorts {
  readonly packagings: Pick<Packagings, 'change'>;
  readonly journal: MovementJournal;
  readonly events: MovementEvents;
  readonly signals: MovementEvents;
  readonly telemetry: PackagingTelemetry;
  readonly nextId: () => string;
  readonly now: () => Date;
}

export class PackagingRecorder {
  constructor(private readonly ports: PackagingRecorderPorts) {}

  async record(store: StoreScope, locked: Packaging, draft: PackagingMovement): Promise<Packaging> {
    const { packagings, journal, events, signals, telemetry, nextId, now } = this.ports;
    const { scope, storeId } = store;
    if (!journal.inTransaction(scope)) throw new StockTransactionRequiredError();
    const counts = countsAfter(locked, draft);
    await packagings.change(store, locked.id, counts);
    const movement = {
      ...draft,
      item: { storeId, packagingId: locked.id, name: locked.name },
      isAlreadyPaid: draft.isAlreadyPaid === true && isPurchase(draft),
      productId: null,
      id: nextId(),
      recordedAt: draft.recordedAt ?? now(),
    };
    await journal.append(scope, movement);
    await events.recorded(scope, movement);
    await signals.recorded(scope, movement);
    const after = { ...locked, ...counts };
    if (hasBecomeLow(locked, after)) await telemetry.becameLow(store, after);
    return after;
  }
}
