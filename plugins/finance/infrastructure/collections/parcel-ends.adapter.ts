import { ParcelEndIds, UnknownParcelEndError } from '@cod/plugin-tracking';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { ParcelEndUnknownError } from '../../domain/errors';
import type { OrderWithoutEnd } from '../../domain/ports/held-cash.port';
import type { ParcelEnds } from '../../domain/ports/parcel-ends.port';
import { OtelCollectionSignals } from './collection.signals';

@Injectable()
export class ParcelEndsAdapter implements ParcelEnds {
  constructor(
    private readonly ids: ParcelEndIds,
    private readonly signals: OtelCollectionSignals,
  ) {}

  async giveIds(tx: TenantScope, inIdOrder: readonly OrderWithoutEnd[]): Promise<void> {
    const unknown: OrderWithoutEnd[] = [];
    for (const order of inIdOrder) if (!(await this.hasKnownEnd(tx, order.id))) unknown.push(order);
    if (unknown.length === 0) return;
    this.signals.parcelEndUnknown(
      tx,
      unknown.map(({ id }) => id),
    );
    throw new ParcelEndUnknownError(unknown);
  }

  private async hasKnownEnd(tx: TenantScope, codOrderId: string): Promise<boolean> {
    try {
      return (await this.ids.endIdOf(tx, codOrderId)) !== null;
    } catch (error: unknown) {
      if (error instanceof UnknownParcelEndError) return false;
      throw error;
    }
  }
}
