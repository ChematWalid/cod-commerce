import { type CancelOrderRequest, inOrderLockOrder, type Snowflake, type TenantScope } from '@cod/shared';
import { ParcelAnswerForbiddenError, ParcelAnswerOutdatedError } from '../domain/errors';
import type { NeverSentParcels } from '../domain/ports/live-parcels.port';
import type { ActionOrder, ActionOrderReader } from '../domain/ports/order-actions.port';
import { type ActionCaller, callerOrderOf } from './action-caller';
import type { OrderActionResult, OrderActionsService } from './order-actions.service';

/** The locks a cancel takes, for a flow that has to write between them. */
export interface CancelLocks {
  orderRow(scope: TenantScope, order: ActionOrder): Promise<void>;
  counters(scope: TenantScope, order: ActionOrder): Promise<void>;
}

export interface CancelNeverSentPorts {
  readonly orders: ActionOrderReader;
  readonly locks: CancelLocks;
  readonly parcels: NeverSentParcels;
  readonly actions: Pick<OrderActionsService, 'cancel'>;
}

export interface CancelNeverSentRequest extends CancelOrderRequest {
  readonly neverSentParcelIds: readonly Snowflake[];
}

export interface CancelledNeverSent {
  readonly result: OrderActionResult;
  readonly reportSettled: () => void;
}

const NOTHING_TO_REPORT = (): void => undefined;

export class CancelNeverSentService {
  constructor(private readonly ports: CancelNeverSentPorts) {}

  async cancel(
    caller: ActionCaller,
    id: string,
    { neverSentParcelIds, ...request }: CancelNeverSentRequest,
    answerableStoreIds: ReadonlySet<string>,
  ): Promise<CancelledNeverSent> {
    const { orders, locks, parcels, actions } = this.ports;
    const { scope } = caller;
    const order = await callerOrderOf(orders, caller, id);
    if (!answerableStoreIds.has(order.storeId)) throw new ParcelAnswerForbiddenError();
    const parcelIds = [...new Set(neverSentParcelIds)];
    let reportSettled = NOTHING_TO_REPORT;
    await inOrderLockOrder({
      orderRows: () => locks.orderRow(scope, order),
      parcelRows: () => parcels.lock(scope, parcelIds),
      counters: () => locks.counters(scope, order),
      stock: async () => {
        reportSettled = await this.settled(caller, id, parcelIds);
      },
    });
    return { result: await actions.cancel(caller, id, request), reportSettled };
  }

  private async settled(caller: ActionCaller, id: string, parcelIds: readonly string[]): Promise<() => void> {
    const locked = await callerOrderOf(this.ports.orders, caller, id);
    if (locked.status === 'Cancelled') return NOTHING_TO_REPORT;
    const reportSettled = await this.ports.parcels.settle(caller.scope, id, parcelIds);
    if (reportSettled === null) throw new ParcelAnswerOutdatedError();
    return reportSettled;
  }
}
