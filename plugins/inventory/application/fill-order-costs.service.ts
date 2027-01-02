import { ACTIVITY_ACTIONS, type FillOrderCostsBody } from '@cod/shared';
import { OrderCostsChangedError, OrderCostsNotFoundError } from '../domain/errors';
import type { MissingCosts, SoldVariant } from '../domain/ports/order-costs.port';
import type { StockCaller, StockDeskPorts, StockRequest } from '../domain/ports/stock-desk.port';
import { isRepeated } from './repeated-request';

export interface FillOrderCostsPorts extends Pick<StockDeskPorts, 'requests' | 'activity'> {
  readonly shelf: Pick<StockDeskPorts['shelf'], 'lock'>;
  readonly costs: Pick<MissingCosts, 'soldIn' | 'fill'>;
  readonly now: () => Date;
}

export class FillOrderCostsService {
  constructor(private readonly ports: FillOrderCostsPorts) {}

  async fill(caller: StockCaller, body: FillOrderCostsBody, request: StockRequest): Promise<void> {
    const { variantId, unitCost, seen } = body;
    if (await isRepeated(this.ports, caller, request)) return;
    await this.sold(caller, variantId);
    await this.ports.shelf.lock(caller.scope, [variantId]);
    const { name, ordersWithoutCost } = await this.sold(caller, variantId);
    if (ordersWithoutCost !== seen) throw new OrderCostsChangedError();
    await this.ports.costs.fill(caller, { variantId, unitCost, filledAt: this.ports.now() });
    await this.ports.activity.record(caller, {
      action: ACTIVITY_ACTIONS.ORDER_COSTS_FILLED,
      variant: { variantId, name },
      summary: `Buy price set on past orders: ${name}`,
    });
  }

  private async sold(caller: StockCaller, variantId: string): Promise<SoldVariant> {
    const sold = await this.ports.costs.soldIn(caller, variantId);
    if (sold === null) throw new OrderCostsNotFoundError();
    return sold;
  }
}
