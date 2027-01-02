import { OrderCostsReader } from '@cod/plugin-inventory';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { goodsCostOf } from '../../domain/dues/compensation';
import type { GoodsCosts } from '../../domain/ports/goods-costs.port';

@Injectable()
export class GoodsCostsAdapter implements GoodsCosts {
  constructor(private readonly costs: OrderCostsReader) {}

  async ofOrders(scope: TenantScope, codOrderIds: readonly string[]): Promise<ReadonlyMap<string, number | null>> {
    const goods = await this.costs.costsOf(scope, codOrderIds);
    return new Map(codOrderIds.map((id) => [id, goodsCostOf(goods.filter(({ codOrderId }) => codOrderId === id))]));
  }
}
