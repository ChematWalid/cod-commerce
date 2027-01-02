import {
  compareLockIds,
  isSnowflake,
  ORDER_CARRIER_ERROR_CODES as C,
  type ParcelDoubtView,
  type SettledDoubtView,
  type SettleDoubtRequest,
  type TenantScope,
} from '@cod/shared';
import {
  DoubtAnsweredError,
  errorNameOf,
  OrderCarrierRefusalError,
  ParcelCountedSinceError,
  type SettledAs,
} from '../domain/errors';
import type { ParcelRecord } from '../domain/parcel';
import type { CarrierAccountStore } from '../domain/ports/account-store.port';
import type { AcceptedParcel, OrderParcels, ParcelStore } from '../domain/ports/dispatch-job.port';
import type { DispatchOrders } from '../domain/ports/dispatch-orders.port';
import type { DoubtJournal, ShortItems } from '../domain/ports/doubt.port';
import type { DispatchReach } from '../domain/ports/order-carrier.port';
import type { DoubtEnd, TakeoverSignals } from '../domain/ports/takeover.port';
import { reachesOrder } from '../domain/reach';
import type { CarrierAdapterRegistry } from './adapter-registry';
import type { Adoption, DoubtSettlement } from './doubt-settlement';
import { notingWhenOwnOrderFails } from './own-order';
import type { ParcelDoubtViews } from './parcel-doubt-views';
import type { SentVersion } from './sent-version';

export interface SettleDoubtPorts<Ctx> {
  readonly reach: DispatchReach<Ctx>;
  readonly orders: Pick<DispatchOrders, 'placesOf' | 'findForDispatch'>;
  readonly parcels: Pick<ParcelStore, 'find' | 'lock'> & Pick<OrderParcels, 'ofOrders'>;
  readonly accounts: Pick<CarrierAccountStore, 'find'>;
  readonly adapters: Pick<CarrierAdapterRegistry, 'find'>;
  readonly doubts: Pick<DoubtSettlement, 'carrierHasIt' | 'neverSent' | 'handledByHand'>;
  readonly views: Pick<ParcelDoubtViews, 'of' | 'awaitAnswer'>;
  readonly version: Pick<SentVersion, 'isOutdated'>;
  readonly journal: DoubtJournal;
  readonly memberOf: (scope: TenantScope) => Promise<number | null>;
  readonly shortItems: ShortItems;
  readonly signals: Pick<TakeoverSignals, 'doubtEnded' | 'takeoverFaulted'>;
  readonly isNumberTaken: (error: unknown) => boolean;
}

type CarrierHasIt = Extract<SettleDoubtRequest, { answer: 'carrierHasIt' }>;
type ByHand = Extract<SettleDoubtRequest, { answer: 'handledByHand' }>;
type Settled = SettledDoubtView & { readonly end: DoubtEnd };

const answerOf = ({ neverSentAt, trackingNumber, ownOrderId, handledAt }: ParcelRecord): SettledAs | null => {
  if (handledAt !== null) return 'handledByHand';
  if (ownOrderId !== null) return 'ownOrder';
  if (neverSentAt !== null) return 'neverSent';
  return trackingNumber === null ? null : 'carrierHasIt';
};

const NONE_SHORT: readonly string[] = [];
const NOTHING_MORE = { shortItems: NONE_SHORT, ownOrder: null } as const;

export class SettleDoubtService<Ctx> {
  constructor(private readonly ports: SettleDoubtPorts<Ctx>) {}

  doubts(ctx: Ctx, codOrderId: string): Promise<readonly ParcelDoubtView[]> {
    return this.ports.reach.run(ctx, async (caller) => {
      await this.assertReached(caller, codOrderId);
      return this.ports.views.of(caller.scope, await this.ports.parcels.ofOrders(caller.scope, [codOrderId]));
    });
  }

  async settle(ctx: Ctx, codOrderId: string, request: SettleDoubtRequest): Promise<SettledDoubtView> {
    const { end, ...settled } = await notingWhenOwnOrderFails(
      (isNoteOnly) => this.answer(ctx, codOrderId, request, isNoteOnly),
      ({ parcel: { id: parcelId, businessId }, cause }) => {
        this.ports.signals.takeoverFaulted({ parcelId, businessId, error: errorNameOf(cause) });
      },
    ).catch((error: unknown) => {
      throw this.ports.isNumberTaken(error) ? new OrderCarrierRefusalError(C.TRACKING_NUMBER_TAKEN) : error;
    });
    this.ports.signals.doubtEnded(end);
    return settled;
  }

  private answer(ctx: Ctx, codOrderId: string, request: SettleDoubtRequest, isNoteOnly: boolean): Promise<Settled> {
    return this.ports.reach.run(ctx, async (caller) => {
      await this.assertReached(caller, codOrderId);
      const { scope } = caller;
      if (request.answer === 'neverSent') return this.neverSent(scope, codOrderId, request.parcelId);
      if (request.answer === 'handledByHand') return this.handledByHand(scope, codOrderId, request);
      return this.carrierHasIt(scope, codOrderId, request, isNoteOnly);
    });
  }

  async awaitsAnswer(scope: TenantScope, codOrderId: string): Promise<boolean> {
    return this.ports.views.awaitAnswer(scope, await this.ports.parcels.ofOrders(scope, [codOrderId]));
  }

  async lock(scope: TenantScope, parcelIds: readonly string[]): Promise<void> {
    for (const parcelId of [...parcelIds].sort(compareLockIds)) await this.ports.parcels.lock(scope, parcelId);
  }

  async settleWithCancel(
    scope: TenantScope,
    codOrderId: string,
    parcelIds: readonly string[],
  ): Promise<(() => void) | null> {
    const ends: DoubtEnd[] = [];
    for (const parcelId of parcelIds) {
      const parcel = await this.ports.parcels.find(scope, parcelId);
      if (parcel?.codOrderId !== codOrderId) return null;
      if ((await this.ports.doubts.neverSent(scope, parcelId, 'member')) !== 'settled') return null;
      ends.push(await this.neverSentEnd(scope, parcel));
    }
    return () => {
      for (const end of ends) this.ports.signals.doubtEnded(end);
    };
  }

  private async neverSent(scope: TenantScope, codOrderId: string, parcelId: string): Promise<Settled> {
    const parcel = await this.parcelOf(scope, codOrderId, parcelId);
    const settled = await this.ports.doubts.neverSent(scope, parcelId, 'member');
    if (settled === 'found') throw new OrderCarrierRefusalError(C.PARCEL_FOUND);
    if (settled === null) throw await this.answeredAlready(scope, parcelId);
    return { ...NOTHING_MORE, outcome: 'neverSent', end: await this.neverSentEnd(scope, parcel) };
  }

  private async neverSentEnd(scope: TenantScope, parcel: ParcelRecord): Promise<DoubtEnd> {
    await this.ports.journal.answered(scope, parcel, { answer: 'neverSent' });
    return this.endOf(scope, parcel, 'member');
  }

  private async handledByHand(
    scope: TenantScope,
    codOrderId: string,
    { parcelId, answer, areGoodsBack, wereBackAtCount = [], note }: ByHand,
  ): Promise<Settled> {
    const parcel = await this.parcelOf(scope, codOrderId, parcelId);
    const actorId = await this.ports.memberOf(scope);
    const settled = await this.ports.doubts.handledByHand(scope, parcelId, { areGoodsBack, actorId, wereBackAtCount });
    if (settled === null) throw await this.answeredAlready(scope, parcelId);
    if (settled === 'notByHand') throw new OrderCarrierRefusalError(C.PARCEL_NOT_BY_HAND);
    if (settled.kind === 'countedSince') throw new ParcelCountedSinceError(settled.products);
    await this.ports.journal.answered(scope, parcel, {
      ...{ answer, areGoodsBack, note: note ?? null },
      atLastCount: settled.products,
    });
    return { ...NOTHING_MORE, outcome: 'handledByHand', end: await this.endOf(scope, parcel, 'handled_by_hand') };
  }

  private async carrierHasIt(
    scope: TenantScope,
    codOrderId: string,
    request: CarrierHasIt,
    isNoteOnly: boolean,
  ): Promise<Settled> {
    const parcel = await this.parcelOf(scope, codOrderId, request.parcelId);
    if (parcel.neverSentAt !== null && parcel.foundNumber === null) throw new DoubtAnsweredError('neverSent');
    const accepted = await this.acceptedOf(scope, parcel, request);
    const short = await this.ports.shortItems.of(scope, codOrderId);
    const isOutdated = (tx: TenantScope, locked: ParcelRecord) => this.ports.version.isOutdated(tx, locked);
    const found = { accepted, by: 'member', isOutdated, isNoteOnly } as const;
    const adoption = await this.ports.doubts.carrierHasIt(scope, parcel.id, found);
    const settled = await this.settledBy(scope, parcel, adoption);
    await this.ports.journal.answered(scope, parcel, { answer: 'carrierHasIt' });
    if (adoption?.kind !== 'adopted') return settled;
    const lacking = [...short].filter((id) => !adoption.countedOutVariantIds.includes(id));
    return { ...settled, shortItems: await this.namesOf(scope, parcel, new Set(lacking)) };
  }

  private async settledBy(scope: TenantScope, parcel: ParcelRecord, adoption: Adoption | null): Promise<Settled> {
    if (adoption === null) throw await this.answeredAlready(scope, parcel.id);
    if (adoption.kind === 'numberTaken') throw new OrderCarrierRefusalError(C.TRACKING_NUMBER_TAKEN);
    if (adoption.kind === 'adopted') {
      return { ...NOTHING_MORE, outcome: 'shipped', end: await this.endOf(scope, parcel, 'member') };
    }
    if (adoption.kind === 'ownOrder') {
      const { codOrderId: id, orderNumber, shortVariantIds } = adoption;
      const shortItems = await this.namesOf(scope, { ...parcel, codOrderId: id }, new Set(shortVariantIds));
      const end = { ...(await this.endOf(scope, parcel, 'own_order')), ownOrderId: id };
      return { outcome: 'ownOrder', shortItems, ownOrder: { id, orderNumber }, end };
    }
    if (!adoption.isNewlyFound && !adoption.isNoteOnly) throw new OrderCarrierRefusalError(C.ORDER_CANNOT_FOLLOW);
    const outcome = adoption.isNoteOnly ? 'ownOrderFailed' : 'recorded';
    return { ...NOTHING_MORE, outcome, end: await this.endOf(scope, parcel, 'not_adopted') };
  }

  private async acceptedOf(
    scope: TenantScope,
    { carrierAccountId, foundNumber, carrierParcelId, trackingStatus }: ParcelRecord,
    typed: CarrierHasIt,
  ): Promise<AcceptedParcel> {
    if (foundNumber !== null) {
      return { trackingNumber: foundNumber, carrierParcelId, trackingStatus: trackingStatus ?? 'to-desk' };
    }
    if (typed.trackingNumber === undefined) throw new OrderCarrierRefusalError(C.TRACKING_NUMBER_REQUIRED);
    const account = await this.ports.accounts.find(scope, carrierAccountId);
    const adapter = account === null ? undefined : this.ports.adapters.find(account.system);
    if (adapter?.capabilities.needsCarrierParcelId === true && typed.carrierParcelId === undefined) {
      throw new OrderCarrierRefusalError(C.CARRIER_PARCEL_ID_REQUIRED);
    }
    const { trackingNumber } = typed;
    return { trackingNumber, carrierParcelId: typed.carrierParcelId ?? null, trackingStatus: 'to-desk' };
  }

  private async namesOf(
    scope: TenantScope,
    { storeId, codOrderId }: Pick<ParcelRecord, 'storeId' | 'codOrderId'>,
    short: ReadonlySet<string>,
  ): Promise<readonly string[]> {
    if (short.size === 0) return NONE_SHORT;
    const [order] = await this.ports.orders.findForDispatch(scope, [storeId], [codOrderId]);
    const goods = (order?.items ?? []).flatMap((item) => [item, ...item.components]);
    const labels = goods.filter(({ variantId }) => short.has(variantId)).map(({ label }) => label ?? '');
    return [...new Set(labels)];
  }

  private async answeredAlready(scope: TenantScope, parcelId: string): Promise<DoubtAnsweredError> {
    const parcel = await this.ports.parcels.find(scope, parcelId);
    return new DoubtAnsweredError(parcel === null ? null : answerOf(parcel));
  }

  private async endOf(scope: TenantScope, parcel: ParcelRecord, result: DoubtEnd['result']): Promise<DoubtEnd> {
    const account = await this.ports.accounts.find(scope, parcel.carrierAccountId);
    const { id: parcelId, codOrderId } = parcel;
    return { parcelId, codOrderId, businessId: scope.businessId, system: account?.system ?? 'unknown', result };
  }

  private async parcelOf(scope: TenantScope, codOrderId: string, parcelId: string): Promise<ParcelRecord> {
    const parcel = await this.ports.parcels.find(scope, parcelId);
    if (parcel?.codOrderId !== codOrderId) throw new OrderCarrierRefusalError(C.PARCEL_NOT_FOUND);
    return parcel;
  }

  private async assertReached(
    caller: Parameters<Parameters<DispatchReach<Ctx>['run']>[1]>[0],
    codOrderId: string,
  ): Promise<void> {
    const ids = isSnowflake(codOrderId) ? [codOrderId] : [];
    const [place] = await this.ports.orders.placesOf(caller.scope, caller.storeIds, ids);
    if (place === undefined || !reachesOrder(caller, place)) throw new OrderCarrierRefusalError(C.ORDER_NOT_FOUND);
  }
}
