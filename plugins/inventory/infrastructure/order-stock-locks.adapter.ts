import { ParcelRepository } from '@cod/plugin-carriers';
import { CodOrderReturnsReader, StockRowLocks } from '@cod/plugin-order-intake';
import { ORDER_DISPATCH, type OrderDispatchPort } from '@cod/plugin-order-ops';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { DispatchedParcel } from '../domain/goods-out';
import type { OrderStockLocks, StockedOrder } from '../domain/ports/order-stock.port';
import { contextOf } from './scope-context';

@Injectable()
export class OrderStockLocksAdapter implements OrderStockLocks {
  constructor(
    @Inject(ORDER_DISPATCH) private readonly dispatch: Pick<OrderDispatchPort, 'lock'>,
    private readonly orders: CodOrderReturnsReader,
    private readonly parcels: ParcelRepository,
    private readonly stockRows: StockRowLocks,
  ) {}

  async order(scope: TenantScope, order: StockedOrder): Promise<ReadonlyMap<string, string | null>> {
    const { codOrderId, storeId } = order;
    await this.dispatch.lock(scope, order);
    const row = await this.orders.find(scope, [storeId], codOrderId, { lock: true, names: true });
    const goods = row?.items.flatMap((line) => [line, ...line.components]);
    return new Map(goods?.map(({ variantId, label }) => [variantId, label]));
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
