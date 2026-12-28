import type { OrderStockView } from '@cod/shared';
import type { ActionOrderReader } from '../domain/ports/order-actions.port';
import type { OrderStockReads } from '../domain/ports/order-stock.port';
import { type ActionCaller, callerOrderOf } from './action-caller';

export interface OrderStockPorts {
  readonly orders: ActionOrderReader;
  readonly stock: OrderStockReads;
}

export class OrderStockService {
  constructor(private readonly ports: OrderStockPorts) {}

  /** @throws {OrderNotFoundError} for an order out of the caller's reach. */
  async stockOf(
    caller: ActionCaller,
    id: string,
    seesNumbersOn: (storeId: string) => boolean,
  ): Promise<OrderStockView> {
    const order = await callerOrderOf(this.ports.orders, caller, id);
    const seesNumbers = seesNumbersOn(order.storeId);
    const lines = await this.ports.stock.of(caller.scope, [order.id]);
    return {
      lines: lines.map(({ variantId, isShort, available }) => ({
        variantId,
        isShort,
        ...(seesNumbers ? { available } : {}),
      })),
    };
  }
}
