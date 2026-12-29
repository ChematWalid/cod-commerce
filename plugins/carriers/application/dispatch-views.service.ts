import {
  type DispatchAgentView,
  type DispatchBatchResult,
  type DispatchOrderView,
  isSnowflake,
  ORDER_CARRIER_ERROR_CODES as C,
  type OrderParcelView,
  type TenantScope,
} from '@cod/shared';
import { batchResultOf } from '../domain/batch-result';
import { OrderCarrierRefusalError } from '../domain/errors';
import { orderDisagrees, parcelCheckOf } from '../domain/order-agreement';
import { shownParcelOf, type ParcelRecord } from '../domain/parcel';
import type { DispatchOrders } from '../domain/ports/dispatch-orders.port';
import type { OrderParcels } from '../domain/ports/dispatch-job.port';
import type { DispatchAccounts, DispatchBatches } from '../domain/ports/dispatch-request.port';
import type { DispatchCaller, DispatchReach } from '../domain/ports/order-carrier.port';
import { reachesOrder } from '../domain/reach';
import type { ParcelDoubtViews } from './parcel-doubt-views';

/** What {@link DispatchViewsService} reads. */
export interface DispatchViewsPorts<Ctx> {
  readonly reach: DispatchReach<Ctx>;
  readonly orders: Pick<DispatchOrders, 'placesOf' | 'findForDispatch'>;
  readonly parcels: Pick<OrderParcels, 'ofOrders' | 'byIds'>;
  readonly batches: Pick<DispatchBatches, 'find'>;
  readonly accounts: Pick<DispatchAccounts, 'list' | 'named'>;
  readonly doubts: Pick<ParcelDoubtViews, 'of'>;
  readonly requesterOf: (ctx: Ctx) => Promise<string | null>;
}

/** What members read of dispatches: a batch they made, an order's parcel, the accounts to choose from. */
export class DispatchViewsService<Ctx> {
  constructor(private readonly ports: DispatchViewsPorts<Ctx>) {}

  /** The accounts a dispatch can name, oldest first: what the dialog shows a member who cannot open the carriers tab. */
  agents(ctx: Ctx): Promise<readonly DispatchAgentView[]> {
    return this.ports.reach.run(ctx, async ({ scope }) =>
      (await this.ports.accounts.list(scope)).map(({ id, name, system }) => ({ id, name, system })),
    );
  }

  /** The orders of `ids` the caller reaches, as the dispatch dialog shows them: no phone and no address. */
  orders(ctx: Ctx, ids: readonly string[]): Promise<readonly DispatchOrderView[]> {
    return this.ports.reach.run(ctx, async (caller) => {
      const found = await this.ports.orders.findForDispatch(caller.scope, caller.storeIds, ids);
      return found
        .filter((order) => reachesOrder(caller, order))
        .map(({ id, orderNumber, recipient, items, carrierAccountId }) => ({
          id,
          orderNumber,
          customerName: recipient.name,
          items: items.map(({ label, quantity }) => ({ label, quantity })),
          carrierAccountId,
        }));
    });
  }

  /**
   * The results of a batch, for the member who made it and only of the orders they still reach (M12).
   *
   * @throws {OrderCarrierRefusalError} `batch-not-found` for anyone else's and an unknown one alike.
   */
  async batch(ctx: Ctx, batchId: string): Promise<DispatchBatchResult> {
    const requester = await this.ports.requesterOf(ctx);
    return this.ports.reach.run(ctx, async (caller) => {
      const { scope } = caller;
      const batch = await this.ports.batches.find(scope, batchId);
      if (batch === null || requester === null || batch.requestedById !== requester) {
        throw new OrderCarrierRefusalError(C.BATCH_NOT_FOUND);
      }
      const parcels = await this.ports.parcels.byIds(scope, batch.parcelIds);
      const failures = batch.preflightFailures;
      const reached = await this.reachedOf(
        caller,
        [...parcels, ...failures].map(({ codOrderId }) => codOrderId),
      );
      return batchResultOf({ id: batch.id, preflightFailures: failures, parcels }, (id) => reached.has(id));
    });
  }

  /**
   * The order's live parcel, else its newest, or null before its first dispatch. It never shows the carrier's own words, which may
   * quote the buyer.
   *
   * @throws {OrderCarrierRefusalError} `order-not-found` for an order out of the caller's reach.
   */
  parcel(ctx: Ctx, codOrderId: string): Promise<OrderParcelView> {
    return this.ports.reach.run(ctx, async (caller) => {
      if (!(await this.reachedOf(caller, [codOrderId])).has(codOrderId)) {
        throw new OrderCarrierRefusalError(C.ORDER_NOT_FOUND);
      }
      const ofOrder = await this.ports.parcels.ofOrders(caller.scope, [codOrderId]);
      const shown = shownParcelOf(ofOrder);
      if (shown === undefined) return { parcel: null, doubts: [] };
      const doubts = await this.ports.doubts.of(caller.scope, ofOrder);
      const [order] = await this.ports.orders.findForDispatch(caller.scope, caller.storeIds, [codOrderId]);
      return { parcel: await this.viewOf(caller.scope, shown, order?.status), doubts };
    });
  }

  private async viewOf(
    scope: TenantScope,
    parcel: ParcelRecord,
    orderStatus: string | undefined,
  ): Promise<NonNullable<OrderParcelView['parcel']>> {
    const { id, state, reason, carrierAccountId, trackingNumber, trackingStatus, openingAllowed } = parcel;
    const agent = await this.ports.accounts.named(scope, carrierAccountId);
    return {
      id,
      state,
      reason,
      agent: agent ?? { id: carrierAccountId, name: '', system: '' },
      trackingNumber,
      trackingStatus: state === 'failed' ? null : trackingStatus,
      openingAllowed,
      createdAt: parcel.createdAt.toISOString(),
      dispatchedAt: parcel.dispatchedAt?.toISOString() ?? null,
      orderDisagrees: state === 'dispatched' && orderDisagrees(parcel, orderStatus),
      check: parcelCheckOf(parcel),
    };
  }

  private async reachedOf(caller: DispatchCaller, ids: readonly string[]): Promise<ReadonlySet<string>> {
    const places = await this.ports.orders.placesOf(caller.scope, caller.storeIds, ids.filter(isSnowflake));
    return new Set(places.filter((place) => reachesOrder(caller, place)).map(({ id }) => id));
  }
}
