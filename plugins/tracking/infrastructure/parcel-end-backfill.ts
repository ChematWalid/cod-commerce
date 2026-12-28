import { ParcelRepository } from '@cod/plugin-carriers';
import { CodOrderTrackingWriter } from '@cod/plugin-order-intake';
import { catchUpTask } from '@cod/plugin-platform-jobs';
import { TenantTransaction } from '@cod/plugin-tenancy';
import { inOrderLockOrder, type TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { ScheduledTask } from '@vendure/core';
import { RecordedEnds } from '../application/recorded-ends';
import type { TrackedParcel } from '../domain/ports/apply-parcel-event.port';
import { scopedTransactions } from './apply-parcel-event.providers';
import { LateBusinessesAdapter } from './late-businesses.adapter';
import { TrackedOrdersAdapter } from './tracked-orders.adapter';

const BATCH = 500;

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
    let parcels = 0;
    let after: string | undefined;
    do {
      const page = await this.businesses.after(after);
      for (const scope of page.scopes) parcels += await this.ofBusiness(scope);
      after = page.nextAfter;
    } while (after !== undefined);
    return { parcels };
  }

  private async ofBusiness(scope: TenantScope): Promise<number> {
    let count = 0;
    let after: string | undefined = '0';
    while (after !== undefined) {
      const orderIds = await this.rows.endedWithoutId(scope, { after, limit: BATCH });
      const parcels = await this.parcels.ofOrders(scope, orderIds);
      for (const parcel of parcels.filter(({ state }) => state === 'dispatched')) {
        await scopedTransactions(this.transactions).run(scope, (tx) => this.recorded(tx, parcel));
        count += 1;
      }
      after = orderIds.length < BATCH ? undefined : orderIds.at(-1);
    }
    return count;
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
