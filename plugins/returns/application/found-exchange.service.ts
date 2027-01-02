import type { TenantScope } from '@cod/shared';
import { canTakeAgain, newReturnOf } from '../domain/opening';
import type { ExchangeLinks } from '../domain/ports/exchanges.port';
import type { ReturnedOrder, ReturnedOrders, ReturnJournal } from '../domain/ports/returned-orders.port';
import { returnOfExchange } from '../domain/return-state';
import type { ReturnSettlement } from './return-settlement';

export interface FoundExchangePorts {
  readonly orders: Pick<ReturnedOrders<never>, 'find'>;
  readonly links: Pick<ExchangeLinks, 'link'>;
  readonly journal: Pick<ReturnJournal, 'exchangeFound'>;
}

export interface FoundExchange {
  readonly storeId: string;
  readonly sentForId: string;
  readonly exchangeId: string;
}

export class FoundExchangeService {
  constructor(
    private readonly ports: FoundExchangePorts,
    private readonly settlement: Pick<ReturnSettlement, 'settlePlanned' | 'insert'>,
  ) {}

  async follow(scope: TenantScope, { storeId, sentForId, exchangeId }: FoundExchange): Promise<void> {
    const { original, credit } = await this.exchangedBy(scope, storeId, sentForId);
    const returns = await this.settlement.settlePlanned(scope, original);
    const planned = returnOfExchange(returns, sentForId);
    if (planned === undefined) throw new Error(`No return was planned for the exchange ${sentForId}`);
    const isFree = canTakeAgain(original, returns, planned);
    await this.ports.links.link(scope, { originalId: original.id, exchangeId, credit, isCurrent: isFree });
    const own = { kind: 'exchange', state: isFree ? 'planned' : 'void', exchangeOrderId: exchangeId } as const;
    await this.settlement.insert(scope, { ...newReturnOf(original, planned.items), ...own });
    await this.ports.journal.exchangeFound(scope, original, exchangeId);
  }

  private async exchangedBy(
    scope: TenantScope,
    storeId: string,
    sentForId: string,
  ): Promise<{ readonly original: ReturnedOrder; readonly credit: number }> {
    const { orders } = this.ports;
    const sentFor = await orders.find(scope, [storeId], sentForId);
    const originalId = sentFor?.exchangeOfOrderId ?? null;
    const credit = sentFor?.exchangeCredit ?? null;
    if (originalId === null || credit === null) throw new Error(`Order ${sentForId} is no exchange in its store`);
    const original = await orders.find(scope, [storeId], originalId, { lock: true });
    if (original === null) throw new Error(`Exchange ${sentForId} has no original in its store`);
    return { original, credit };
  }
}
