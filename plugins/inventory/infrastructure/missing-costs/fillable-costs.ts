import { ACTIVITY_ACTIONS, inOrderLockOrder } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { CostGap, FillableCosts, FilledCosts } from '../../domain/ports/order-costs.port';
import type { StockCaller, StoreScope } from '../../domain/ports/stock-desk.port';
import { MissingCostsRepository } from '../missing-costs.repository';
import { PackagingCostsRepository } from '../packaging/packaging-costs.repository';
import { PackagingRepository } from '../packaging/packaging.repository';
import { StockActivityAdapter } from '../stock-activity.adapter';
import { VendureShelf } from '../vendure-shelf';

const action = ACTIVITY_ACTIONS.ORDER_COSTS_FILLED;

interface FilledItem {
  readonly id: string;
  readonly name: string;
}

@Injectable()
export class FillableGoods implements FillableCosts {
  constructor(
    private readonly shelf: VendureShelf,
    private readonly costs: MissingCostsRepository,
    private readonly activity: StockActivityAdapter,
  ) {}

  async lock(caller: StockCaller, id: string): Promise<void> {
    await inOrderLockOrder({
      orderRows: () => this.costs.lockOrders(caller, id),
      stock: () => this.shelf.lock(caller.scope, [id]),
    });
  }

  find(store: StoreScope, id: string): Promise<CostGap | null> {
    return this.costs.find(store, id);
  }

  fill(store: StoreScope, costs: FilledCosts): Promise<void> {
    return this.costs.fill(store, costs);
  }

  tell(caller: StockCaller, { id: variantId, name }: FilledItem): Promise<void> {
    const summary = `Missing buy price filled in: ${name}`;
    return this.activity.record(caller, { action, variant: { variantId, name }, summary });
  }
}

@Injectable()
export class FillablePackaging implements FillableCosts {
  constructor(
    private readonly packagings: PackagingRepository,
    private readonly costs: PackagingCostsRepository,
    private readonly activity: StockActivityAdapter,
  ) {}

  lock(caller: StockCaller, id: string): Promise<unknown> {
    return this.packagings.lock(caller, [id]);
  }

  find(store: StoreScope, id: string): Promise<CostGap | null> {
    return this.costs.find(store, id);
  }

  fill(store: StoreScope, costs: FilledCosts): Promise<void> {
    return this.costs.fill(store, costs);
  }

  tell(caller: StockCaller, { id: packagingId, name }: FilledItem): Promise<void> {
    return this.activity.recordPackaging(caller, { action, packagingId, name });
  }
}
