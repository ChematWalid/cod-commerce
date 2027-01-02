import { ParcelRepository } from '@cod/plugin-carriers';
import { CodOrderReturnsReader, type ReturnableOrder, StockRowLocks } from '@cod/plugin-order-intake';
import { ORDER_DISPATCH, type OrderDispatchPort } from '@cod/plugin-order-ops';
import { goodsPlaceOf, reachedBuyer, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { DispatchedParcel } from '../domain/goods-out';
import type { LockedOrderRow, OrderStockLocks, StockedOrder } from '../domain/ports/order-stock.port';
import { namesOfGoods } from './names-of-goods';
import { contextOf } from './scope-context';

function lostEndIdOf({ id, lostAt, endId }: ReturnableOrder): string | null {
  if (lostAt === null) return null;
  if (endId === null) throw new Error(`Order ${id} is lost without the end that says so`);
  return endId;
}

@Injectable()
export class OrderStockLocksAdapter implements OrderStockLocks {
  constructor(
    @Inject(ORDER_DISPATCH) private readonly dispatch: Pick<OrderDispatchPort, 'lock'>,
    private readonly orders: CodOrderReturnsReader,
    private readonly parcels: ParcelRepository,
    private readonly stockRows: StockRowLocks,
  ) {}

  async order(scope: TenantScope, order: StockedOrder): Promise<LockedOrderRow> {
    const { codOrderId, storeId } = order;
    await this.dispatch.lock(scope, order);
    const row = await this.orders.find(scope, [storeId], codOrderId, { lock: true, names: true });
    if (row === null) return { names: new Map(), lostEndId: null, place: 'away', hasReachedBuyer: false };
    const standing = { place: goodsPlaceOf(row), hasReachedBuyer: reachedBuyer(row) };
    return { names: namesOfGoods(row), lostEndId: lostEndIdOf(row), ...standing };
  }

  async dispatchedParcel(scope: TenantScope, { codOrderId }: StockedOrder): Promise<DispatchedParcel | null> {
    const ofOrder = await this.parcels.ofOrders(scope, [codOrderId]);
    const dispatched = ofOrder.find(({ state }) => state === 'dispatched');
    return dispatched === undefined ? null : this.parcels.lock(scope, dispatched.id);
  }

  async stock(scope: TenantScope, variantIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    const variants = await this.stockRows.lockForOrder(contextOf(scope), variantIds);
    return new Map([...variants].map(([variantId, { sku }]) => [variantId, sku]));
  }
}
