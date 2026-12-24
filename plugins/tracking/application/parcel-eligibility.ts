import type { ParcelActionKind, TenantScope } from '@cod/shared';
import { refusalOf } from '../domain/parcel-action-rules';
import type { ActionEnd, ActionParcels, ParcelCarriers } from '../domain/ports/parcel-actions.port';

/** Asked by the worker just before the carrier is: the parcel may have moved on since the request. */
export class ParcelEligibility {
  constructor(
    private readonly parcels: Pick<ActionParcels, 'find'>,
    private readonly carriers: ParcelCarriers,
  ) {}

  async check(scope: TenantScope, kind: ParcelActionKind, parcelId: string): Promise<ActionEnd | null> {
    const parcel = await this.parcels.find(scope, parcelId);
    const accountIds = parcel === null ? [] : [parcel.carrierAccountId];
    const carriers = await this.carriers.of(scope, accountIds);
    const code = refusalOf(kind, parcel, carriers.get(parcel?.carrierAccountId ?? ''));
    return code === null ? null : { status: 'failed', code };
  }
}
