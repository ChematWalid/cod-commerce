import {
  acceptedTotalOf,
  type GivenBefore,
  goodsPaidOf,
  goodsShareOf,
  NOTHING_GIVEN,
  paidUnitsOf,
  reachedBuyer,
  type TenantScope,
} from '@cod/shared';
import { arrivedUnitsOf } from '../domain/arrived';
import type { ReturnedOrder, ReturnedOrders } from '../domain/ports/returned-orders.port';
import type { ReturnRecord, ReturnsStore } from '../domain/ports/returns-store.port';
import type { ChosenUnits } from '../domain/units';

/** What the buyer paid for goods they give back in an exchange, whole DZD (D5307, D6331). */
export class ExchangeCredit {
  constructor(
    private readonly orders: Pick<ReturnedOrders<never>, 'find'>,
    private readonly returns: Pick<ReturnsStore, 'linesOf'>,
  ) {}

  async of(
    scope: TenantScope,
    order: ReturnedOrder,
    returns: readonly ReturnRecord[],
    chosen: readonly ChosenUnits[],
  ): Promise<number> {
    const keptGoods = acceptedTotalOf(order, order.items) - order.shippingPrice;
    const goodsPaid = goodsPaidOf({ ...order, keptGoods, isCreditPaid: await this.isCreditPaid(scope, order) });
    const units = chosen.map(({ itemId, quantity }) => ({ id: itemId, quantity }));
    return goodsShareOf(goodsPaid, order.items, units, await this.refundedBefore(scope, order, returns, goodsPaid));
  }

  private async refundedBefore(
    scope: TenantScope,
    { items }: ReturnedOrder,
    returns: readonly ReturnRecord[],
    goodsPaid: number,
  ): Promise<GivenBefore> {
    const units = [];
    for (const { id, kind, state, items: expected } of returns) {
      if (kind !== 'after-delivery' || state !== 'processed') continue;
      units.push(...paidUnitsOf(arrivedUnitsOf(items, expected, await this.returns.linesOf(scope, id))));
    }
    return { units, amount: goodsShareOf(goodsPaid, items, units, NOTHING_GIVEN) };
  }

  private async isCreditPaid(scope: TenantScope, order: ReturnedOrder): Promise<boolean> {
    let { exchangeOfOrderId: originalId } = order;
    while (originalId !== null) {
      const original = await this.orders.find(scope, [order.storeId], originalId);
      if (original === null) throw new Error(`No order ${originalId} behind the exchange ${order.id}`);
      if (!reachedBuyer(original)) return false;
      originalId = original.exchangeOfOrderId;
    }
    return true;
  }
}
