import { compareLockIds, type ParcelStatusEvent, type TenantScope } from '@cod/shared';
import type { ScopedTransactions, TrackedOrders, TrackedParcel } from '../domain/ports/apply-parcel-event.port';
import type { TrackingActionSignals } from '../domain/ports/parcel-actions.port';
import type { ApplyParcelEventService } from './apply-parcel-event.service';
import { carrierInputsOf } from './carrier-event-inputs';

/** What {@link CarrierEventsService} works with. */
export interface CarrierEventsPorts {
  readonly transactions: ScopedTransactions;
  readonly parcels: {
    /** The account's live parcels with one of these tracking numbers. */
    ofTracking(
      scope: TenantScope,
      carrierAccountId: string,
      trackingNumbers: readonly string[],
    ): Promise<readonly (TrackedParcel & { readonly trackingNumber: string | null })[]>;
  };
  readonly orders: Pick<TrackedOrders, 'lock'>;
  readonly events: Pick<ApplyParcelEventService, 'apply'>;
  readonly signals: Pick<TrackingActionSignals, 'eventsRejected'>;
}

/** The dispatch of a parcel is still being saved; the caller's retry applies its events. */
export class ParcelNotReadyError extends Error {
  override readonly name = 'ParcelNotReadyError';

  constructor(parcelId: string) {
    super(`Parcel ${parcelId} is still being dispatched`);
  }
}

/** What a carrier reports about the parcels of one account, by tracking number: a webhook's events (P5.S4). */
export class CarrierEventsService {
  constructor(private readonly ports: CarrierEventsPorts) {}

  /**
   * Applies the events, all or none, and answers how many were of a parcel of this account. The others are skipped: a
   * merchant also makes parcels on the carrier's own site.
   *
   * @throws {ParcelNotReadyError} when one of the parcels is still being dispatched.
   */
  apply(scope: TenantScope, carrierAccountId: string, events: readonly ParcelStatusEvent[]): Promise<number> {
    return this.ports.transactions.run(scope, async (tx) => {
      const numbers = [...new Set(events.map(({ trackingNumber }) => trackingNumber))];
      const parcels = [...(await this.ports.parcels.ofTracking(tx, carrierAccountId, numbers))];
      parcels.sort((left, right) => compareLockIds(left.orderId, right.orderId));
      // Every order row before anything else (`ORDER_LOCK_ORDER`): no other flow then waits for what an earlier one took.
      for (const parcel of parcels) await this.ports.orders.lock(tx, parcel);
      let known = 0;
      for (const { id, trackingNumber } of parcels) {
        known += await this.applyTo(
          tx,
          id,
          events.filter((event) => event.trackingNumber === trackingNumber),
        );
      }
      return known;
    });
  }

  private async applyTo(tx: TenantScope, parcelId: string, events: readonly ParcelStatusEvent[]): Promise<number> {
    const inputs = carrierInputsOf(parcelId, events);
    const count = events.length - inputs.length;
    if (count > 0) this.ports.signals.eventsRejected({ parcelId, count });
    for (const input of inputs) {
      if ((await this.ports.events.apply(tx, input)) === 'busy') throw new ParcelNotReadyError(parcelId);
    }
    return inputs.length;
  }
}
