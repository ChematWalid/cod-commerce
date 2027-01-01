import type { ParcelDoubtView, TenantScope } from '@cod/shared';
import { TAKEOVER_WINDOW_MS } from '../domain/constants';
import { isLiveParcel, type ParcelRecord } from '../domain/parcel';
import type { DispatchAccounts } from '../domain/ports/dispatch-request.port';
import type { UnitsAsSent } from '../domain/ports/doubt.port';
import { holdingUnitsOf, inDoubtOf, notAdoptedOf } from '../domain/unanswered';
import type { CarrierAdapterRegistry } from './adapter-registry';
import type { OwnOrder } from './own-order';

export interface ParcelDoubtViewPorts {
  readonly accounts: Pick<DispatchAccounts, 'named'>;
  readonly adapters: Pick<CarrierAdapterRegistry, 'find'>;
  readonly units: UnitsAsSent;
  readonly ownOrder: Pick<OwnOrder, 'planFor'>;
  readonly now: () => Date;
}

export class ParcelDoubtViews {
  constructor(private readonly ports: ParcelDoubtViewPorts) {}

  async of(scope: TenantScope, ofOrder: readonly ParcelRecord[]): Promise<readonly ParcelDoubtView[]> {
    const views: ParcelDoubtView[] = [];
    for (const parcel of inDoubtOf(ofOrder)) {
      const { leadsTo, blockedBy } = await this.ahead(scope, parcel, ofOrder);
      const answers = ['neverSent', 'carrierHasIt'] as const;
      views.push(await this.viewOf(scope, parcel, { state: 'inDoubt', answers, leadsTo, blockedBy }));
    }
    for (const parcel of notAdoptedOf(ofOrder)) {
      const ahead = await this.ahead(scope, parcel, ofOrder);
      const answers = ahead.leadsTo === null ? [] : (['carrierHasIt'] as const);
      views.push(await this.viewOf(scope, parcel, { state: 'notAdopted', answers, ...ahead }));
    }
    return views;
  }

  async awaitAnswer(scope: TenantScope, ofOrder: readonly ParcelRecord[]): Promise<boolean> {
    for (const parcel of holdingUnitsOf(ofOrder)) {
      if (parcel.foundNumber === null || (await this.mayBeFollowed(scope, parcel, ofOrder))) return true;
    }
    return false;
  }

  private async ahead(
    scope: TenantScope,
    parcel: ParcelRecord,
    ofOrder: readonly ParcelRecord[],
  ): Promise<Pick<ParcelDoubtView, 'leadsTo' | 'blockedBy'>> {
    if (await this.mayBeFollowed(scope, parcel, ofOrder)) return { leadsTo: 'thisOrder', blockedBy: null };
    const { kind } = await this.ports.ownOrder.planFor(scope, parcel, ofOrder);
    return { leadsTo: kind === 'possible' ? 'ownOrder' : null, blockedBy: kind === 'productDeleted' ? kind : null };
  }

  private async mayBeFollowed(
    scope: TenantScope,
    { codOrderId, storeId, fulfilmentId }: ParcelRecord,
    ofOrder: readonly ParcelRecord[],
  ): Promise<boolean> {
    if (fulfilmentId === null || ofOrder.some(isLiveParcel)) return false;
    return this.ports.units.stillHeld(scope, { codOrderId, storeId, fulfilmentId });
  }

  private async viewOf(
    scope: TenantScope,
    parcel: ParcelRecord,
    told: Pick<ParcelDoubtView, 'state' | 'answers' | 'leadsTo' | 'blockedBy'>,
  ): Promise<ParcelDoubtView> {
    const { id: parcelId, carrierAccountId, foundNumber, createdAt, neverSentAt, stateAt } = parcel;
    const agent = await this.ports.accounts.named(scope, carrierAccountId);
    const adapter = agent === null ? undefined : this.ports.adapters.find(agent.system);
    const isWithinWindow = this.ports.now().getTime() - stateAt.getTime() < TAKEOVER_WINDOW_MS;
    const isNumberKnown = foundNumber !== null;
    return {
      parcelId,
      ...told,
      agent: agent ?? { id: carrierAccountId, name: '', system: '' },
      sentAt: createdAt.toISOString(),
      foundNumber,
      neverSentAt: neverSentAt?.toISOString() ?? null,
      isCarrierStillAsked: adapter?.findParcel !== undefined && isWithinWindow,
      needsTrackingNumber: !isNumberKnown,
      needsCarrierParcelId: !isNumberKnown && adapter?.capabilities.needsCarrierParcelId === true,
    };
  }
}
