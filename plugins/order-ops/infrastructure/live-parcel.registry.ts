import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { LiveParcelRegistrar, LiveParcels } from '../domain/ports/live-parcels.port';

/** The injection token carriers registers its {@link LiveParcels} through, without importing order-ops' internals. */
export const LIVE_PARCEL_REGISTRAR = Symbol('LIVE_PARCEL_REGISTRAR');

@Injectable()
export class RegisteredLiveParcels implements LiveParcels, LiveParcelRegistrar {
  private parcels: LiveParcels | undefined;

  register(parcels: LiveParcels): void {
    if (this.parcels !== undefined) throw new Error('A lookup of live parcels is already registered');
    this.parcels = parcels;
  }

  async hasLive(scope: TenantScope, codOrderId: string): Promise<boolean> {
    return (await this.parcels?.hasLive(scope, codOrderId)) ?? false;
  }
}
