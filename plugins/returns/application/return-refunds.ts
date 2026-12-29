import type { TenantScope } from '@cod/shared';
import { holdsOldGoods } from '../domain/credit-use';
import type { ReturnedOrder, ReturnedOrders } from '../domain/ports/returned-orders.port';
import type { ReturnsStore } from '../domain/ports/returns-store.port';
import { unitsLeftOf } from '../domain/units';
import { proposalsOf, RefundFactsReader } from './refund-facts';

export interface ReturnRefund {
  readonly returnId: string;
  readonly amount: number;
  readonly processedAt: Date;
}

export class ReturnRefunds {
  private readonly facts: RefundFactsReader;

  constructor(
    private readonly orders: Pick<ReturnedOrders<never>, 'find'>,
    private readonly returns: Pick<ReturnsStore, 'ofOrder' | 'ofExchange' | 'linesOf'>,
  ) {
    this.facts = new RefundFactsReader(orders, returns);
  }

  async ofOrder(scope: TenantScope, codOrderId: string): Promise<readonly ReturnRefund[]> {
    const returns = await this.returns.ofOrder(scope, codOrderId);
    const [first] = returns;
    if (first === undefined) return [];
    const order = await this.orderOf(scope, first.storeId, codOrderId);
    const proposals = proposalsOf(await this.facts.of(scope, order, returns));
    return returns.flatMap(({ id, kind, processedAt }) =>
      kind === 'after-delivery' && processedAt !== null
        ? [{ returnId: id, processedAt, amount: proposals.get(id) ?? 0 }]
        : [],
    );
  }

  async creditStands(scope: TenantScope, exchangeOrderId: string): Promise<boolean> {
    const record = await this.returns.ofExchange(scope, exchangeOrderId);
    if (record === null) throw new Error(`No return was planned for the exchange ${exchangeOrderId}`);
    const { storeId, codOrderId } = record;
    if (!(await this.facts.isCreditPaid(scope, await this.orderOf(scope, storeId, exchangeOrderId)))) return false;
    const original = await this.orderOf(scope, storeId, codOrderId);
    return holdsOldGoods(record, unitsLeftOf(original.items, await this.returns.ofOrder(scope, codOrderId)));
  }

  private async orderOf(scope: TenantScope, storeId: string, id: string): Promise<ReturnedOrder> {
    const order = await this.orders.find(scope, [storeId], id);
    if (order === null) throw new Error(`The order ${id} of a return is not in its store`);
    return order;
  }
}
