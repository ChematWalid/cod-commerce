import { ParcelRepository } from '@cod/plugin-carriers';
import { CodOrderTrackingWriter } from '@cod/plugin-order-intake';
import { catchUpTask } from '@cod/plugin-platform-jobs';
import { TenantTransaction } from '@cod/plugin-tenancy';
import { attemptEach, inOrderLockOrder, type TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { ScheduledTask } from '@vendure/core';
import { everyActiveBusiness } from '../application/active-businesses';
import { RecordedEnds } from '../application/recorded-ends';
import type { TrackedParcel } from '../domain/ports/apply-parcel-event.port';
import { scopedTransactions } from './apply-parcel-event.providers';
import { LateBusinessesAdapter } from './late-businesses.adapter';
import { TrackedOrdersAdapter } from './tracked-orders.adapter';
import { trackingSignals } from './tracking.signals';

const BATCH = 500;

interface EndedParcel {
  readonly scope: TenantScope;
  readonly parcel: TrackedParcel;
}

export class ParcelEndsNotRecordedError extends Error {
  override readonly name = 'ParcelEndsNotRecordedError';

  constructor(parcels: number) {
    super(`The ends of ${String(parcels)} parcels could not be recorded`);
  }
}

@Injectable()
export class ParcelEndBackfill {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    private readonly businesses: LateBusinessesAdapter,
    private readonly transactions: TenantTransaction,
    private readonly orders: TrackedOrdersAdapter,
    private readonly rows: CodOrderTrackingWriter,
    private readonly parcels: ParcelRepository,
    private readonly ends: RecordedEnds,
  ) {}

  async run(): Promise<{ parcels: number }> {
    const transactions = scopedTransactions(this.transactions);
    let parcels = 0;
    await attemptEach(this.endedWithoutRecord(), {
      work: async ({ scope, parcel }) => {
        await transactions.run(scope, (tx) => this.recorded(tx, parcel));
        parcels += 1;
      },
      failed: ({ scope: { businessId }, parcel: { id: parcelId } }, error) => {
        trackingSignals.endNotRecorded({ businessId, parcelId }, error);
      },
      error: (failures) => new ParcelEndsNotRecordedError(failures),
    });
    return { parcels };
  }

  private async *endedWithoutRecord(): AsyncGenerator<EndedParcel> {
    for await (const scope of everyActiveBusiness(this.businesses)) yield* this.ofBusiness(scope);
  }

  private async *ofBusiness(scope: TenantScope): AsyncGenerator<EndedParcel> {
    let after: string | undefined = '0';
    while (after !== undefined) {
      const orderIds = await this.rows.endedWithoutId(scope, { after, limit: BATCH });
      const parcels = await this.parcels.ofOrders(scope, orderIds);
      for (const parcel of parcels) if (parcel.state === 'dispatched') yield { scope, parcel };
      after = orderIds.length < BATCH ? undefined : orderIds.at(-1);
    }
  }

  private recorded(tx: TenantScope, parcel: TrackedParcel): Promise<void> {
    return inOrderLockOrder({
      orderRows: () => this.orders.lock(tx, parcel),
      parcelRows: async () => {
        const locked = await this.parcels.lock(tx, parcel.id);
        if (locked !== null) await this.ends.presentOf(tx, locked);
      },
    });
  }
}

export const parcelEndBackfillTask: ScheduledTask = catchUpTask({
  id: 'parcel-end-backfill',
  schedule: '20 3 * * *',
  description: 'Records the end of parcels that ended under a version without recorded ends',
  timeoutMs: 600_000,
  run: (injector) => injector.get(ParcelEndBackfill).run(),
});
