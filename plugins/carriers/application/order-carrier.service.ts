import { CARRIER_ACCOUNT_ERROR_CODES } from '@cod/shared';
import { ORDER_CARRIER_ERROR_CODES as C } from '../domain/constants';
import { CarrierAccountRefusalError, OrderCarrierRefusalError } from '../domain/errors';
import type {
  CarrierOrder,
  CarrierOrders,
  DispatchCaller,
  DispatchReach,
  LiveParcels,
  OrderCarrierActivity,
  SharedAccounts,
} from '../domain/ports/order-carrier.port';

/** What a change of an order's carrier goes through; every port but the reach joins the reach's transaction. */
export interface OrderCarrierPorts<Ctx> {
  readonly reach: DispatchReach<Ctx>;
  readonly orders: CarrierOrders;
  readonly accounts: SharedAccounts;
  readonly parcels: LiveParcels;
  readonly activity: OrderCarrierActivity;
}

const reaches = ({ storeIds, assigned }: DispatchCaller, { storeId, assigneeId }: CarrierOrder): boolean =>
  storeIds.includes(storeId) &&
  (assigned?.storeIds.includes(storeId) !== true || assigneeId === assigned.administratorId);

/** Chooses the carrier one order will be dispatched with. */
export class OrderCarrierService<Ctx> {
  constructor(private readonly ports: OrderCarrierPorts<Ctx>) {}

  /**
   * Sets the order's carrier account, or clears it (null). The order row is locked before the account is shared: every
   * flow that takes both takes them in this order, or it could deadlock with an account delete between them.
   *
   * @throws {OrderCarrierRefusalError} for an order out of reach, not Confirmed, or with a live parcel.
   * @throws {CarrierAccountRefusalError} `account-not-found` for another business's, a deleted or an unknown account.
   */
  setCarrier(ctx: Ctx, codOrderId: string, accountId: string | null): Promise<void> {
    return this.ports.reach.run(ctx, (caller) => this.change(caller, codOrderId, accountId));
  }

  private async change(caller: DispatchCaller, codOrderId: string, accountId: string | null): Promise<void> {
    const { scope, storeIds } = caller;
    const order = await this.ports.orders.lock(scope, codOrderId);
    if (order === undefined || !reaches(caller, order)) throw new OrderCarrierRefusalError(C.ORDER_NOT_FOUND);
    if (order.status !== 'Confirmed') throw new OrderCarrierRefusalError(C.ORDER_NOT_CONFIRMED);
    if (accountId !== null && !(await this.ports.accounts.share(scope, accountId))) {
      throw new CarrierAccountRefusalError(CARRIER_ACCOUNT_ERROR_CODES.NOT_FOUND);
    }
    if (await this.ports.parcels.hasLive(scope, codOrderId)) throw new OrderCarrierRefusalError(C.PARCEL_LIVE);
    await this.ports.orders.setCarrier(scope, storeIds, codOrderId, accountId);
    await this.ports.activity.carrierChanged(scope, { codOrderId, storeId: order.storeId });
  }
}
