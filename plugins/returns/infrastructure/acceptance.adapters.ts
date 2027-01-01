import { isLiveParcel, type ParcelRecord, ParcelRepository, unansweredOf } from '@cod/plugin-carriers';
import { CodOrderAcceptanceWriter } from '@cod/plugin-order-intake';
import {
  ActionStores,
  ORDER_TIMELINE_WRITER,
  type OrderTimelineWriter,
  SettingsActivityAdapter,
} from '@cod/plugin-order-ops';
import { EveryStorePermissions } from '@cod/plugin-tenancy';
import { ParcelEndIds, RegisteredCorrectedStock, UnknownParcelEndError } from '@cod/plugin-tracking';
import {
  ACTIVITY_ACTIONS,
  type ContradictedReturn,
  isParcelEnd,
  PAYOUT_PERMISSION,
  type PermissionKey,
  RETURN_ERROR_CODES,
  type TenantScope,
  toSnowflake,
  type UndoneReturn,
} from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { ForbiddenError, type RequestContext } from '@vendure/core';
import { ReturnRefusalError } from '../domain/errors';
import type {
  AcceptanceAction,
  AcceptanceChange,
  AcceptanceJournal,
  AcceptanceMember,
  AcceptanceMembers,
  AcceptedOrders,
  AcceptedParcels,
  StandingAcceptance,
  UndoneStockPreview,
} from '../domain/ports/acceptance.port';

const KEYS: readonly PermissionKey[] = ['orders.acceptance.record', 'orders.acceptance.correct'];
const REVERSE: PermissionKey = 'orders.returns.reverse';

const SUMMARIES: Readonly<Record<AcceptanceAction, string>> = {
  record: 'What the buyer kept or paid recorded',
  correct: 'What the buyer kept or paid corrected',
  undo: 'What the buyer kept or paid taken back',
};

@Injectable()
export class AcceptanceMembersAdapter implements AcceptanceMembers<RequestContext> {
  constructor(
    private readonly stores: ActionStores,
    private readonly everyStore: EveryStorePermissions,
  ) {}

  async run<T>(ctx: RequestContext, work: (member: AcceptanceMember) => Promise<T>): Promise<T> {
    const seesPayout = (await this.everyStore.heldOf(ctx, [PAYOUT_PERMISSION])).has(PAYOUT_PERMISSION);
    const reversing = (await this.stores.holdings(ctx, [REVERSE])).get(REVERSE);
    try {
      return await this.stores.runWithAny(ctx, KEYS, (caller, storesHolding) => {
        const may = (permission: PermissionKey, storeId: string): boolean =>
          permission === REVERSE ? reversing?.has(storeId) === true : storesHolding(permission).includes(storeId);
        return work({ caller, may, seesPayout });
      });
    } catch (error: unknown) {
      if (error instanceof ForbiddenError) throw new ReturnRefusalError(RETURN_ERROR_CODES.NOT_FOUND);
      throw error;
    }
  }
}

const isOnItsWay = (parcel: ParcelRecord): boolean =>
  isLiveParcel(parcel) && !(parcel.trackingStatus !== null && isParcelEnd(parcel.trackingStatus));

@Injectable()
export class AcceptedOrdersAdapter implements AcceptedOrders, AcceptedParcels, UndoneStockPreview, AcceptanceJournal {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    private readonly acceptances: CodOrderAcceptanceWriter,
    private readonly parcels: ParcelRepository,
    private readonly ends: ParcelEndIds,
    private readonly stock: RegisteredCorrectedStock,
    @Inject(ORDER_TIMELINE_WRITER) private readonly timeline: OrderTimelineWriter,
    private readonly activity: SettingsActivityAdapter,
  ) {}

  write(tx: TenantScope, codOrderId: string, { units, ...standing }: StandingAcceptance): Promise<void> {
    return this.acceptances.record(tx, codOrderId, standing, units);
  }

  async mayStillArrive(scope: TenantScope, codOrderId: string): Promise<boolean> {
    const sent = await this.parcels.ofOrders(scope, [codOrderId]);
    return sent.some(isOnItsWay) || unansweredOf(sent) !== undefined;
  }

  async takenOf(scope: TenantScope, codOrderId: string): Promise<string | null> {
    const sent = await this.parcels.ofOrders(scope, [codOrderId]);
    return sent.find(({ state }) => state === 'dispatched')?.id ?? null;
  }

  async nameEnd(tx: TenantScope, codOrderId: string): Promise<void> {
    try {
      await this.ends.endIdOf(tx, codOrderId);
    } catch (error: unknown) {
      if (!(error instanceof UnknownParcelEndError)) throw error;
    }
  }

  async of(tx: TenantScope, storeId: string, returns: readonly UndoneReturn[]): Promise<ContradictedReturn[]> {
    const ids = returns.map(({ id }) => id);
    const stock = await this.stock.undoing(tx, storeId, ids);
    return returns.map((undone) => {
      const own = stock.filter(({ returnId }) => returnId === undone.id);
      return {
        ...undone,
        moves: own.flatMap(({ moves }) => moves),
        countedSince: own.flatMap(({ countedSince }) => countedSince),
      };
    });
  }

  async accepted(tx: TenantScope, change: AcceptanceChange): Promise<void> {
    const { action, order, standing, refusedUnits, actorId } = change;
    const { id: codOrderId, storeId } = order;
    const cash = standing.returnedCash ?? (order.exchangeCredit === null ? standing.acceptedTotal : null);
    await this.timeline.append(tx, {
      ...{ codOrderId, storeId, kind: 'acceptance', actorKind: 'staff', actorId },
      payload: { acceptanceAction: action, acceptanceId: standing.acceptanceId, refusedUnits, cash },
    });
    await this.activity.recordOrder(tx, {
      action: ACTIVITY_ACTIONS.ORDER_UPDATED,
      summary: SUMMARIES[action],
      storeId,
      diff: { codOrderId: toSnowflake(codOrderId), from: null, to: null, changedFields: ['acceptance'] },
    });
  }
}
