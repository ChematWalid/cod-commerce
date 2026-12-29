import type { ReturnKind, TenantScope } from '@cod/shared';
import type { ReturnedOrder, ReturnedOrders } from '../domain/ports/returned-orders.port';
import type { ReturnedStock } from '../domain/ports/returned-stock.port';
import type { ReturnsStore } from '../domain/ports/returns-store.port';
import { proposalsOf, RefundFactsReader } from './refund-facts';

const GIVEN_BACK: readonly ReturnKind[] = ['after-delivery', 'exchange'];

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
    stock: Pick<ReturnedStock, 'foundOf'>,
  ) {
    this.facts = new RefundFactsReader(orders, returns, stock);
  }

  async ofOrder(scope: TenantScope, codOrderId: string): Promise<readonly ReturnRefund[]> {
    const returns = await this.returns.ofOrder(scope, codOrderId);
    const [first] = returns;
    if (first === undefined) return [];
    const order = await this.orderOf(scope, first.storeId, codOrderId);
    const proposals = proposalsOf(await this.facts.of(scope, order, returns));
    return returns.flatMap(({ id, kind, processedAt }) =>
      GIVEN_BACK.includes(kind) && processedAt !== null
        ? [{ returnId: id, processedAt, amount: proposals.get(id) ?? 0 }]
        : [],
    );
  }

  async creditStands(scope: TenantScope, exchangeOrderId: string): Promise<boolean> {
    const [planned] = await this.returns.ofExchange(scope, exchangeOrderId);
    if (planned === undefined) throw new Error(`No return was planned for the exchange ${exchangeOrderId}`);
    const { storeId, codOrderId } = planned;
    const original = await this.orderOf(scope, storeId, codOrderId);
    const exchanged = await this.facts.exchangedOf(scope, original, await this.returns.ofOrder(scope, codOrderId));
    return exchanged.some(({ exchange, use }) => exchange.id === exchangeOrderId && use === 'standing');
  }

  private async orderOf(scope: TenantScope, storeId: string, id: string): Promise<ReturnedOrder> {
    const order = await this.orders.find(scope, [storeId], id);
    if (order === null) throw new Error(`The order ${id} of a return is not in its store`);
    return order;
  }
}
