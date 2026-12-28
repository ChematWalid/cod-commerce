import { type ParcelRecord } from '@cod/plugin-carriers';
import { CarrierSilence } from '@cod/plugin-order-ops';
import { RequestTenantScope, tenantOf, TenantTransaction } from '@cod/plugin-tenancy';
import { type CountedSince, isParcelEnd, type TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService, type RequestContext } from '@vendure/core';
import { ParcelEndIds } from '../application/parcel-end-ids.service';
import { UnknownParcelEndError } from '../domain/errors';
import type { RecordedEnd } from '../domain/ports/parcel-ends.port';
import type { TrackedEnds } from '../domain/ports/tracking-reads.port';
import { scopedTransactions } from './apply-parcel-event.providers';
import { RegisteredCorrectedStock } from './corrected-stock.registry';
import { ParcelEndRepository } from './parcel-end.repository';

const stockOf = (counted: readonly CountedSince[]): CountedSince[] =>
  counted.map(({ name, bucket }) => ({ name, bucket }));

@Injectable()
export class ShownEnds {
  // eslint-disable-next-line max-params -- wiring: one argument per source of an end
  constructor(
    private readonly transactions: TenantTransaction,
    private readonly recorded: ParcelEndRepository,
    private readonly ids: ParcelEndIds,
    private readonly stock: RegisteredCorrectedStock,
    private readonly silence: CarrierSilence,
    private readonly administrators: AdministratorService,
  ) {}

  async of(ctx: RequestContext, parcel: ParcelRecord | undefined): Promise<TrackedEnds> {
    const scope = new RequestTenantScope(ctx, tenantOf(ctx).businessId);
    const silence = { days: await this.silence.daysOf(scope), now: new Date() };
    if (parcel === undefined) return { end: null, corrections: [], countedSince: [], silence };
    const end = await this.presentOf(scope, parcel);
    const corrections = await this.correctionsOf(ctx, scope, parcel);
    const now = end?.end === 'lost' ? await this.stock.countedSince(scope, parcel) : [];
    const countedSince = stockOf(now.filter(({ returnId }) => returnId === null));
    return { end, corrections, countedSince, silence };
  }

  private async presentOf(scope: TenantScope, parcel: ParcelRecord): Promise<RecordedEnd | null> {
    const end = await this.recorded.presentOf(scope, parcel.id);
    if (end !== null || parcel.trackingStatus === null || !isParcelEnd(parcel.trackingStatus)) return end;
    try {
      await scopedTransactions(this.transactions).run(scope, (tx) => this.ids.endIdOf(tx, parcel.codOrderId));
    } catch (error: unknown) {
      if (error instanceof UnknownParcelEndError) return null;
      throw error;
    }
    return this.recorded.presentOf(scope, parcel.id);
  }

  private async correctionsOf(ctx: RequestContext, scope: TenantScope, parcel: ParcelRecord) {
    const made = await this.recorded.correctionsOf(scope, parcel.id);
    const left = made.length === 0 ? [] : await this.stock.leftAsCounted(scope, parcel);
    return Promise.all(
      made.map(async (correction) => ({
        ...correction,
        by: await this.nameOf(ctx, correction.actorId),
        countedSince: stockOf(left.filter(({ endId }) => endId === correction.endId)),
      })),
    );
  }

  private async nameOf(ctx: RequestContext, actorId: number | null): Promise<string | null> {
    const found = actorId === null ? undefined : await this.administrators.findOne(ctx, actorId);
    return found === undefined ? null : `${found.firstName} ${found.lastName}`.trim();
  }
}
