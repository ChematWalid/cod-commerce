import type { DoubtAnswer, ParcelDoubtView, TenantScope } from '@cod/shared';
import { TAKEOVER_WINDOW_MS } from '../domain/constants';
import type { ParcelRecord } from '../domain/parcel';
import type { DispatchAccounts } from '../domain/ports/dispatch-request.port';
import type { UnitsAsSent } from '../domain/ports/doubt.port';
import { holdingUnitsOf, inDoubtOf, notAdoptedOf } from '../domain/unanswered';
import type { CarrierAdapterRegistry } from './adapter-registry';
import { type Ahead, aheadOf, noOrderCanEverFollow, orderMayFollow } from './may-follow';
import type { OwnOrder } from './own-order';
import type { ParcelSteps } from './parcel-steps';

export interface ParcelDoubtViewPorts {
  readonly accounts: Pick<DispatchAccounts, 'named'>;
  readonly adapters: Pick<CarrierAdapterRegistry, 'find'>;
  readonly units: UnitsAsSent;
  readonly ownOrder: Pick<OwnOrder, 'planFor'>;
  readonly steps: Pick<ParcelSteps, 'countedSince'>;
  readonly now: () => Date;
}

function answersFor(ahead: Ahead): readonly DoubtAnswer[] {
  if (ahead.leadsTo !== null) return ['carrierHasIt'];
  return noOrderCanEverFollow(ahead) ? ['handledByHand'] : [];
}

export class ParcelDoubtViews {
  constructor(private readonly ports: ParcelDoubtViewPorts) {}

  async of(scope: TenantScope, ofOrder: readonly ParcelRecord[]): Promise<readonly ParcelDoubtView[]> {
    const views: ParcelDoubtView[] = [];
    for (const parcel of inDoubtOf(ofOrder)) {
      const { leadsTo, blockedBy } = await aheadOf(this.ports, scope, parcel, ofOrder);
      const answers = ['neverSent', 'carrierHasIt'] as const;
      views.push(await this.viewOf(scope, parcel, { state: 'inDoubt', answers, leadsTo, blockedBy }));
    }
    for (const parcel of notAdoptedOf(ofOrder)) {
      const ahead = await aheadOf(this.ports, scope, parcel, ofOrder);
      views.push(await this.viewOf(scope, parcel, { state: 'notAdopted', answers: answersFor(ahead), ...ahead }));
    }
    return views;
  }

  async awaitAnswer(scope: TenantScope, ofOrder: readonly ParcelRecord[]): Promise<boolean> {
    for (const parcel of holdingUnitsOf(ofOrder)) {
      if (parcel.foundNumber === null || (await orderMayFollow(this.ports.units, scope, parcel, ofOrder))) return true;
    }
    return false;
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
    const isByHand = told.answers.includes('handledByHand');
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
      countedSince: isByHand ? await this.ports.steps.countedSince(scope, parcel) : [],
    };
  }
}
