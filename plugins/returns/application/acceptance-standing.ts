import { type AcceptanceForm, exchangeOutcomeOf, type TenantScope } from '@cod/shared';
import { acceptanceBlockOf, type AcceptanceStanding, takesOnlyEverything } from '../domain/acceptance-rules';
import type { AcceptanceMember, AcceptedParcels } from '../domain/ports/acceptance.port';
import type { ReturnedOrder, ReturnedOrders } from '../domain/ports/returned-orders.port';
import type { ReturnRecord } from '../domain/ports/returns-store.port';
import { reachedOrder } from './reached-order';
import type { ReturnSettlement } from './return-settlement';

export interface FoundOrder {
  readonly order: ReturnedOrder;
  readonly returns: readonly ReturnRecord[];
}

export interface AcceptanceStandingPorts {
  readonly orders: Pick<ReturnedOrders<never>, 'find'>;
  readonly parcels: Pick<AcceptedParcels, 'mayStillArrive' | 'nameEnd'>;
}

const hasUnnamedEnd = ({ deliveredAt, returnedAt, endId }: ReturnedOrder): boolean =>
  endId === null && (deliveredAt !== null || returnedAt !== null);

/** Reads an order as an acceptance finds it, and says what stands in its way. */
export class AcceptanceStandingReader {
  constructor(
    private readonly ports: AcceptanceStandingPorts,
    private readonly settlement: Pick<ReturnSettlement, 'settlePlanned' | 'standingOf' | 'exchangeOf'>,
  ) {}

  async shown({ caller }: AcceptanceMember, orderId: string): Promise<FoundOrder> {
    const order = await reachedOrder(this.ports.orders, caller, orderId, { lock: false, names: true });
    return { order, returns: (await this.settlement.standingOf(caller.scope, order)).returns };
  }

  async locked({ caller }: AcceptanceMember, orderId: string): Promise<FoundOrder> {
    const { scope } = caller;
    const found = await reachedOrder(this.ports.orders, caller, orderId, { lock: false });
    if (hasUnnamedEnd(found)) await this.ports.parcels.nameEnd(scope, orderId);
    const order = await reachedOrder(this.ports.orders, caller, orderId, { lock: true });
    return { order, returns: await this.settlement.settlePlanned(scope, order) };
  }

  async limitsOf(
    { caller, seesPayout }: AcceptanceMember,
    { order, returns }: FoundOrder,
  ): Promise<Pick<AcceptanceForm, 'blocked' | 'onlyEverything'>> {
    const { scope } = caller;
    const standing: AcceptanceStanding = {
      order,
      returns,
      mayStillArrive: await this.ports.parcels.mayStillArrive(scope, order.id),
      hasLiveExchange: await this.hasLiveExchange(scope, returns),
    };
    const block = acceptanceBlockOf(standing);
    return {
      blocked: block === 'collected' && !seesPayout ? 'not-now' : block,
      onlyEverything: takesOnlyEverything(standing),
    };
  }

  private async hasLiveExchange(scope: TenantScope, returns: readonly ReturnRecord[]): Promise<boolean> {
    for (const record of returns) {
      const exchange = await this.settlement.exchangeOf(scope, record);
      if (exchange === null) continue;
      if (exchangeOutcomeOf(exchange) !== 'void') return true;
      if (await this.ports.parcels.mayStillArrive(scope, exchange.id)) return true;
    }
    return false;
  }
}
