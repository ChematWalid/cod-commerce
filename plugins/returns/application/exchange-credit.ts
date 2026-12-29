import {
  acceptedTotalOf,
  type GivenBefore,
  goodsPaidOf,
  goodsShareOf,
  type PaidUnits,
  paidUnitsOf,
  reachedBuyer,
  type RefundableReturn,
  refundProposalsOf,
  returnedUnitIdOf,
  type StandingCredit,
  type TenantScope,
} from '@cod/shared';
import { arrivedUnitsOf } from '../domain/arrived';
import type { ReturnedOrder, ReturnedOrders } from '../domain/ports/returned-orders.port';
import type { ReturnRecord, ReturnsStore } from '../domain/ports/returns-store.port';
import type { ChosenUnits } from '../domain/units';

const unitsOf = (units: ChosenUnits): PaidUnits => ({ id: returnedUnitIdOf(units), quantity: units.quantity });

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
    const units = chosen.map(unitsOf);
    return goodsShareOf(goodsPaid, order.items, units, await this.givenBefore(scope, order, returns, goodsPaid));
  }

  private async givenBefore(
    scope: TenantScope,
    { items, storeId }: ReturnedOrder,
    returns: readonly ReturnRecord[],
    goodsPaid: number,
  ): Promise<GivenBefore> {
    const refundable: RefundableReturn[] = [];
    const standing: StandingCredit[] = [];
    for (const { id, kind, processedAt, state, exchangeOrderId, items: expected } of returns) {
      if (state !== 'processed') continue;
      if (processedAt === null) throw new Error(`Processed return ${id} has no date`);
      if (kind === 'after-delivery') {
        const arrived = arrivedUnitsOf(items, expected, await this.returns.linesOf(scope, id));
        refundable.push({ id, processedAt, arrived });
      } else if (kind === 'exchange' && exchangeOrderId !== null) {
        const amount = await this.creditOf(scope, storeId, exchangeOrderId);
        standing.push({ at: processedAt, units: expected.map(unitsOf), amount });
      }
    }
    const refunds = refundProposalsOf(goodsPaid, items, refundable, { standing, spentElsewhere: 0 });
    return {
      units: [...refundable.flatMap(({ arrived }) => paidUnitsOf(arrived)), ...standing.flatMap(({ units }) => units)],
      amount: [...refunds.values(), ...standing.map(({ amount }) => amount)].reduce((sum, amount) => sum + amount, 0),
    };
  }

  private async creditOf(scope: TenantScope, storeId: string, exchangeOrderId: string): Promise<number> {
    const exchange = await this.orders.find(scope, [storeId], exchangeOrderId);
    if (exchange === null) throw new Error(`Exchange ${exchangeOrderId} of a processed return is not in its store`);
    return exchange.exchangeCredit ?? 0;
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
