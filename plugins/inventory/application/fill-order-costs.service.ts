import type { FillOrderCostsBody } from '@cod/shared';
import { OrderCostsChangedError, OrderCostsNotFoundError } from '../domain/errors';
import type { CostGap, FillableCosts } from '../domain/ports/order-costs.port';
import type { StockCaller, StockDeskPorts, StockRequest } from '../domain/ports/stock-desk.port';
import { isRepeated } from './repeated-request';

export interface FillOrderCostsPorts extends Pick<StockDeskPorts, 'requests'> {
  readonly goods: FillableCosts;
  readonly packaging: FillableCosts;
  readonly now: () => Date;
}

interface Target {
  readonly id: string;
  readonly costs: FillableCosts;
}

export class FillOrderCostsService {
  constructor(private readonly ports: FillOrderCostsPorts) {}

  async fill(caller: StockCaller, body: FillOrderCostsBody, request: StockRequest): Promise<void> {
    if (await isRepeated(this.ports, caller, request)) return;
    const { id, costs } = this.targetOf(body);
    await found(costs, caller, id);
    await costs.lock(caller, id);
    const { name, missing } = await found(costs, caller, id);
    if (missing !== body.seen) throw new OrderCostsChangedError();
    await costs.fill(caller, { id, unitCost: body.unitCost, filledAt: this.ports.now() });
    await costs.tell(caller, { id, name });
  }

  private targetOf(body: FillOrderCostsBody): Target {
    return 'packagingId' in body
      ? { id: body.packagingId, costs: this.ports.packaging }
      : { id: body.variantId, costs: this.ports.goods };
  }
}

async function found(costs: FillableCosts, caller: StockCaller, id: string): Promise<CostGap> {
  const gap = await costs.find(caller, id);
  if (gap === null) throw new OrderCostsNotFoundError();
  return gap;
}
