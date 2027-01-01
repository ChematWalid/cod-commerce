import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { LiveParcelRegistrar, LiveParcels, NeverSentParcels } from '../domain/ports/live-parcels.port';

export const LIVE_PARCEL_REGISTRAR = Symbol('LIVE_PARCEL_REGISTRAR');

@Injectable()
export class RegisteredLiveParcels implements LiveParcels, NeverSentParcels, LiveParcelRegistrar {
  private parcels: LiveParcels | undefined;
  private neverSent: NeverSentParcels | undefined;

  register(parcels: LiveParcels, neverSent: NeverSentParcels): void {
    if (this.parcels !== undefined) throw new Error('A lookup of live parcels is already registered');
    this.parcels = parcels;
    this.neverSent = neverSent;
  }

  async hasLive(scope: TenantScope, codOrderId: string): Promise<boolean> {
    return (await this.parcels?.hasLive(scope, codOrderId)) ?? false;
  }

  async hasUnsettled(scope: TenantScope, codOrderId: string): Promise<boolean> {
    return (await this.parcels?.hasUnsettled(scope, codOrderId)) ?? false;
  }

  async mayHaveLeftWith(scope: TenantScope, codOrderId: string, fulfilmentId: string): Promise<boolean> {
    return (await this.parcels?.mayHaveLeftWith(scope, codOrderId, fulfilmentId)) ?? false;
  }

  async lock(scope: TenantScope, parcelIds: readonly string[]): Promise<void> {
    await this.neverSent?.lock(scope, parcelIds);
  }

  async settle(scope: TenantScope, codOrderId: string, parcelIds: readonly string[]): Promise<(() => void) | null> {
    return (await this.neverSent?.settle(scope, codOrderId, parcelIds)) ?? null;
  }

  async hasInDoubt(scope: TenantScope, codOrderId: string): Promise<boolean> {
    return (await this.parcels?.hasInDoubt(scope, codOrderId)) ?? false;
  }
}
