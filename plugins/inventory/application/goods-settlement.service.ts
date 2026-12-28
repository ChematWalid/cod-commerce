import type { GoodsPlace, TenantScope } from '@cod/shared';
import type { GoodsBook, StockedOrder } from '../domain/ports/order-stock.port';
import type { GoodsBackBook } from '../domain/ports/return-stock.port';
import { isNothingOut } from '../domain/settled-goods';

export interface GoodsSettlementPorts {
  readonly goods: Pick<GoodsBook, 'movesOf'>;
  readonly back: Pick<GoodsBackBook, 'ofOrder'>;
  readonly orders: { settle(scope: TenantScope, codOrderId: string, at: Date | null): Promise<void> };
  readonly now: () => Date;
}

/** Keeps on the order whether anything of it is still out (D6156). The caller holds the order's lock. */
export class GoodsSettlement {
  constructor(private readonly ports: GoodsSettlementPorts) {}

  async settle(scope: TenantScope, order: StockedOrder, place: GoodsPlace): Promise<void> {
    const moves = await this.ports.goods.movesOf(scope, order);
    const back = await this.ports.back.ofOrder(scope, order);
    await this.ports.orders.settle(scope, order.codOrderId, isNothingOut(place, moves, back) ? this.ports.now() : null);
  }
}
