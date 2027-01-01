import {
  acceptedTotalOf,
  exchangeOutcomeOf,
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
import { arrivedUnitsOf, withFound } from '../domain/arrived';
import { type CreditUse, creditUsesOf } from '../domain/credit-use';
import type { ReturnedOrder, ReturnedOrders } from '../domain/ports/returned-orders.port';
import type { ReturnedStock } from '../domain/ports/returned-stock.port';
import type { ReturnRecord, ReturnsStore } from '../domain/ports/returns-store.port';
import type { ChosenUnits } from '../domain/units';

export interface RefundFacts {
  readonly goodsPaid: number;
  readonly items: readonly PaidItem[];
  readonly refundable: readonly RefundableReturn[];
  readonly credits: { readonly standing: readonly StandingCredit[]; readonly spentElsewhere: number };
}

export interface ExchangedReturn {
  readonly record: ReturnRecord;
  readonly exchange: ReturnedOrder;
  readonly use: CreditUse;
}

export const paidUnitsOfChosen = (units: ChosenUnits): PaidUnits => ({
  id: returnedUnitIdOf(units),
  quantity: units.quantity,
});

export const proposalsOf = ({ goodsPaid, items, refundable, credits }: RefundFacts): ReadonlyMap<string, number> =>
  refundProposalsOf(goodsPaid, items, refundable, credits);

const returnsToRefund = (
  returns: readonly ReturnRecord[],
  exchanged: readonly ExchangedReturn[],
): readonly ReturnRecord[] => {
  const failed = exchanged.filter(({ exchange }) => exchangeOutcomeOf(exchange) === 'void').map(({ record }) => record);
  return returns.filter(
    (record) => record.state === 'processed' && (record.kind === 'after-delivery' || failed.includes(record)),
  );
};

function creditsOf(exchanged: readonly ExchangedReturn[]): RefundFacts['credits'] {
  const standing: StandingCredit[] = [];
  let spentElsewhere = 0;
  for (const { record, exchange, use } of exchanged) {
    const credit = exchange.exchangeCredit ?? 0;
    if (use === 'standing') {
      standing.push({ at: exchange.createdAt, units: record.items.map(paidUnitsOfChosen), amount: credit });
    } else if (use === 'spent-elsewhere') {
      spentElsewhere += Math.min(credit, exchange.acceptedTotal ?? exchange.total);
    }
  }
  return { standing, spentElsewhere };
}

export class RefundFactsReader {
  constructor(
    private readonly orders: Pick<ReturnedOrders<never>, 'find'>,
    private readonly returns: Pick<ReturnsStore, 'linesOf'>,
    private readonly stock: Pick<ReturnedStock, 'foundOf'>,
  ) {}

  async of(scope: TenantScope, order: ReturnedOrder, returns: readonly ReturnRecord[]): Promise<RefundFacts> {
    const isCreditPaid = await this.isCreditPaid(scope, order);
    const keptGoods = acceptedTotalOf(order, order.items) - order.shippingPrice;
    const exchanged = await this.exchangedOf(scope, order, returns);
    return {
      goodsPaid: goodsPaidOf({ ...order, keptGoods, isCreditPaid }),
      items: order.items,
      refundable: await this.refundableOf(scope, order, returnsToRefund(returns, exchanged)),
      credits: creditsOf(exchanged),
    };
  }

  async exchangedOf(
    scope: TenantScope,
    order: ReturnedOrder,
    returns: readonly ReturnRecord[],
  ): Promise<readonly ExchangedReturn[]> {
    const { items, storeId } = order;
    const found: Omit<ExchangedReturn, 'use'>[] = [];
    for (const record of returns) {
      if (record.exchangeOrderId === null || record.state === 'reversed') continue;
      found.push({ record, exchange: await this.exchangeOf(scope, storeId, record.exchangeOrderId) });
    }
    const isCreditPaid = reachedBuyer(order) && (await this.isCreditPaid(scope, order));
    return creditUsesOf({ items, isCreditPaid }, returns, found);
  }

  private async isCreditPaid(scope: TenantScope, { id, storeId, exchangeOfOrderId }: ReturnedOrder): Promise<boolean> {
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
    for (const record of returns) {
      const { id, processedAt, items: expected } = record;
      if (processedAt === null) throw new Error(`Processed return ${id} has no date`);
      refundable.push({
        id,
        processedAt,
        arrived: arrivedUnitsOf(items, expected, await this.arrivedLinesOf(scope, record)),
      });
    }
    return refundable;
  }

  private async arrivedLinesOf(scope: TenantScope, { id: returnId, storeId }: ReturnRecord) {
    const lines = await this.returns.linesOf(scope, returnId);
    if (lines.every(({ missingQty }) => missingQty === 0)) return lines;
    const found = await this.stock.foundOf(scope, { returnId, storeId, lines });
    return lines.map((line) => withFound(line, found));
  }

  private async exchangeOf(scope: TenantScope, storeId: string, id: string): Promise<ReturnedOrder> {
    const exchange = await this.orders.find(scope, [storeId], id);
    if (exchange === null) throw new Error(`Exchange ${id} of a return is not in its store`);
    return exchange;
  }
}
