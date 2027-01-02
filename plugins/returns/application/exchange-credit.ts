import type { TenantScope } from '@cod/shared';
import type { ReturnedOrder, ReturnedOrders } from '../domain/ports/returned-orders.port';
import type { ReturnedStock } from '../domain/ports/returned-stock.port';
import type { ReturnRecord, ReturnsStore } from '../domain/ports/returns-store.port';
import type { ChosenUnits } from '../domain/units';
import { paidUnitsOfChosen, proposalsOf, type RefundFacts, RefundFactsReader } from './refund-facts';

const THIS_EXCHANGE = 'this exchange';

const latestOf = ({ refundable, credits }: RefundFacts): Date =>
  new Date(
    Math.max(0, ...[...refundable.map((one) => one.processedAt), ...credits.standing.map((one) => one.at)].map(Number)),
  );

export class ExchangeCredit {
  private readonly facts: RefundFactsReader;

  constructor(
    orders: Pick<ReturnedOrders<never>, 'find'>,
    returns: Pick<ReturnsStore, 'linesOf'>,
    stock: Pick<ReturnedStock, 'foundOf'>,
  ) {
    this.facts = new RefundFactsReader(orders, returns, stock);
  }

  async of(
    scope: TenantScope,
    order: ReturnedOrder,
    returns: readonly ReturnRecord[],
    chosen: readonly ChosenUnits[],
  ): Promise<number> {
    const facts = await this.facts.of(scope, order, returns);
    const arrived = chosen.map((units) => ({ ...paidUnitsOfChosen(units), refusedQuantity: 0 }));
    const last = { id: THIS_EXCHANGE, processedAt: latestOf(facts), arrived };
    return proposalsOf({ ...facts, refundable: [...facts.refundable, last] }).get(THIS_EXCHANGE) ?? 0;
  }
}
