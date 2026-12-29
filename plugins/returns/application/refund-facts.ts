import {
  acceptedTotalOf,
  goodsPaidOf,
  type PaidItem,
  type PaidUnits,
  reachedBuyer,
  type RefundableReturn,
  refundProposalsOf,
  returnedUnitIdOf,
  type StandingCredit,
  type TenantScope,
} from '@cod/shared';
import { arrivedUnitsOf } from '../domain/arrived';
import { creditUseOf } from '../domain/credit-use';
import type { ReturnedOrder, ReturnedOrders } from '../domain/ports/returned-orders.port';
import type { ReturnRecord, ReturnsStore } from '../domain/ports/returns-store.port';
import { type ChosenUnits, unitsLeftOf } from '../domain/units';

export interface RefundFacts {
  readonly goodsPaid: number;
  readonly items: readonly PaidItem[];
  readonly refundable: readonly RefundableReturn[];
  readonly credits: { readonly standing: readonly StandingCredit[]; readonly spentElsewhere: number };
}

export const paidUnitsOfChosen = (units: ChosenUnits): PaidUnits => ({
  id: returnedUnitIdOf(units),
  quantity: units.quantity,
});

export const proposalsOf = ({ goodsPaid, items, refundable, credits }: RefundFacts): ReadonlyMap<string, number> =>
  refundProposalsOf(goodsPaid, items, refundable, credits);

export class RefundFactsReader {
  constructor(
    private readonly orders: Pick<ReturnedOrders<never>, 'find'>,
    private readonly returns: Pick<ReturnsStore, 'linesOf'>,
  ) {}

  async of(scope: TenantScope, order: ReturnedOrder, returns: readonly ReturnRecord[]): Promise<RefundFacts> {
    const isCreditPaid = await this.isCreditPaid(scope, order);
    const keptGoods = acceptedTotalOf(order, order.items) - order.shippingPrice;
    return {
      goodsPaid: goodsPaidOf({ ...order, keptGoods, isCreditPaid }),
      items: order.items,
      refundable: await this.refundableOf(scope, order, returns),
      credits: await this.creditsOf(scope, order, returns, reachedBuyer(order) && isCreditPaid),
    };
  }

  async isCreditPaid(scope: TenantScope, { id, storeId, exchangeOfOrderId }: ReturnedOrder): Promise<boolean> {
    let originalId = exchangeOfOrderId;
    while (originalId !== null) {
      const original = await this.orders.find(scope, [storeId], originalId);
      if (original === null) throw new Error(`No order ${originalId} behind the exchange ${id}`);
      if (!reachedBuyer(original)) return false;
      originalId = original.exchangeOfOrderId;
    }
    return true;
  }

  private async refundableOf(
    scope: TenantScope,
    { items }: ReturnedOrder,
    returns: readonly ReturnRecord[],
  ): Promise<readonly RefundableReturn[]> {
    const refundable: RefundableReturn[] = [];
    for (const { id, kind, state, processedAt, items: expected } of returns) {
      if (kind !== 'after-delivery' || state !== 'processed') continue;
      if (processedAt === null) throw new Error(`Processed return ${id} has no date`);
      refundable.push({
        id,
        processedAt,
        arrived: arrivedUnitsOf(items, expected, await this.returns.linesOf(scope, id)),
      });
    }
    return refundable;
  }

  private async creditsOf(
    scope: TenantScope,
    { items, storeId }: ReturnedOrder,
    returns: readonly ReturnRecord[],
    isCreditPaid: boolean,
  ): Promise<RefundFacts['credits']> {
    const left = unitsLeftOf(items, returns);
    const standing: StandingCredit[] = [];
    let spentElsewhere = 0;
    for (const record of returns) {
      if (record.exchangeOrderId === null || record.state === 'reversed') continue;
      const exchange = await this.exchangeOf(scope, storeId, record.exchangeOrderId);
      const credit = exchange.exchangeCredit ?? 0;
      const use = creditUseOf(record, exchange, { isCreditPaid, left });
      if (use === 'standing') {
        standing.push({ at: exchange.createdAt, units: record.items.map(paidUnitsOfChosen), amount: credit });
      } else if (use === 'spent-elsewhere') {
        spentElsewhere += Math.min(credit, exchange.acceptedTotal ?? exchange.total);
      }
    }
    return { standing, spentElsewhere };
  }

  private async exchangeOf(scope: TenantScope, storeId: string, id: string): Promise<ReturnedOrder> {
    const exchange = await this.orders.find(scope, [storeId], id);
    if (exchange === null) throw new Error(`Exchange ${id} of a return is not in its store`);
    return exchange;
  }
}
