import { ParcelEndIds, UnknownParcelEndError } from '@cod/plugin-tracking';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { HeldOrder } from '../../domain/collections/coverage';
import { ParcelEndUnknownError } from '../../domain/errors';
import type { ParcelEnds } from '../../domain/ports/parcel-ends.port';
import { OtelCollectionSignals } from './collection.signals';

@Injectable()
export class ParcelEndsAdapter implements ParcelEnds {
  constructor(
    private readonly ids: ParcelEndIds,
    private readonly signals: OtelCollectionSignals,
  ) {}

  async endIdOf(tx: TenantScope, order: Pick<HeldOrder, 'id' | 'orderNumber'>): Promise<string | null> {
    try {
      return await this.ids.endIdOf(tx, order.id);
    } catch (error: unknown) {
      if (!(error instanceof UnknownParcelEndError)) throw error;
      this.signals.parcelEndUnknown(tx, order.id);
      throw new ParcelEndUnknownError(order);
    }
  }
}
