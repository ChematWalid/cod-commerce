import { ParcelRepository } from '@cod/plugin-carriers';
import { CodOrderDispatchReader } from '@cod/plugin-order-intake';
import { ParcelEndIds } from '@cod/plugin-tracking';
import type { ParcelEnd, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { ReturnedParcel } from '../domain/charges/charge';
import { EndedParcelNotFoundError } from '../domain/charges/charge-errors';
import type { LostParcel } from '../domain/dues/compensation';

export interface NamedParcel {
  readonly parcelId: string;
  readonly codOrderId: string;
  readonly storeId: string;
}

export interface HeardReturn extends NamedParcel {
  readonly endId: string | null;
  readonly returnedAt: Date;
}

export interface HeardLoss extends NamedParcel {
  readonly endId: string | null;
  readonly lostAt: Date;
}

@Injectable()
export class EndedParcelsAdapter {
  constructor(
    private readonly parcels: ParcelRepository,
    private readonly orders: CodOrderDispatchReader,
    private readonly ends: ParcelEndIds,
  ) {}

  async carrierOf(scope: TenantScope, named: NamedParcel): Promise<string> {
    return (await this.found(scope, named)).carrierAccountId;
  }

  async returned(tx: TenantScope, { endId: told, returnedAt, ...named }: HeardReturn): Promise<ReturnedParcel | null> {
    const { parcelId, codOrderId, storeId } = named;
    const { carrierAccountId } = await this.found(tx, named);
    const [order] = await this.orders.findForDispatch(tx, [storeId], [codOrderId]);
    if (order === undefined) throw new EndedParcelNotFoundError(parcelId);
    const endId = told ?? (await this.presentEndOf(tx, named, 'returned'));
    if (endId === null) return null;
    const { deliveryType } = order;
    return { endId, parcelId, codOrderId, storeId, carrierAccountId, deliveryType, returnedAt };
  }

  async lost(tx: TenantScope, { endId: told, lostAt, ...named }: HeardLoss): Promise<LostParcel | null> {
    const { parcelId, codOrderId, storeId } = named;
    const { carrierAccountId } = await this.found(tx, named);
    const endId = told ?? (await this.presentEndOf(tx, named, 'lost'));
    return endId === null ? null : { endId, parcelId, codOrderId, storeId, carrierAccountId, lostAt };
  }

  private async presentEndOf(tx: TenantScope, named: NamedParcel, end: ParcelEnd): Promise<string | null> {
    const endId = await this.ends.endIdOf(tx, named.codOrderId);
    const { state, trackingStatus } = await this.found(tx, named);
    return state === 'dispatched' && trackingStatus === end ? endId : null;
  }

  private async found(scope: TenantScope, { parcelId, codOrderId, storeId }: NamedParcel) {
    const parcel = await this.parcels.find(scope, parcelId);
    if (parcel?.codOrderId !== codOrderId || parcel.storeId !== storeId) throw new EndedParcelNotFoundError(parcelId);
    return parcel;
  }
}
