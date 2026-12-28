import type { TenantScope } from '@cod/shared';
import { endFromHistory } from '../domain/end-from-history';
import type { TrackedOrders, TrackedParcel } from '../domain/ports/apply-parcel-event.port';
import type { HeardOfParcel, ParcelEnds, RecordedEnd } from '../domain/ports/parcel-ends.port';
import type { ParcelEndSignals } from '../domain/ports/signals.port';

export interface RecordedEndsPorts {
  readonly ends: Pick<ParcelEnds, 'record' | 'presentOf'>;
  readonly history: Pick<HeardOfParcel, 'inOrderHeard'>;
  readonly orders: Pick<TrackedOrders, 'copy'>;
  readonly signals: ParcelEndSignals;
}

export class RecordedEnds {
  constructor(private readonly ports: RecordedEndsPorts) {}

  async presentOf(tx: TenantScope, lockedParcel: TrackedParcel): Promise<RecordedEnd | null> {
    return (await this.ports.ends.presentOf(tx, lockedParcel.id)) ?? this.recordedFromHistory(tx, lockedParcel);
  }

  private async recordedFromHistory(tx: TenantScope, parcel: TrackedParcel): Promise<RecordedEnd | null> {
    const end = endFromHistory(parcel, await this.ports.history.inOrderHeard(tx, parcel.id));
    const ref = { businessId: tx.businessId, parcelId: parcel.id };
    if (end === null) {
      this.ports.signals.endFromHistory(ref, 'unknown');
      return null;
    }
    const endId = await this.ports.ends.record(tx, end);
    await this.ports.orders.copy(tx, parcel.codOrderId, { endId });
    this.ports.signals.endFromHistory(ref, 'recorded');
    return { ...end, id: endId };
  }
}
