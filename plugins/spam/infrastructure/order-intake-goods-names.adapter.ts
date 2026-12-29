import { CodOrderDispatchReader, variantKeyOf } from '@cod/plugin-order-intake';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { GoodsNames, GoodsNamesPort, StoreVariant } from '../application/ports/goods-names.port';

@Injectable()
export class OrderIntakeGoodsNames implements GoodsNamesPort {
  constructor(@Inject(CodOrderDispatchReader) private readonly orders: CodOrderDispatchReader) {}

  async namesOf(scope: TenantScope, wanted: readonly StoreVariant[]): Promise<GoodsNames> {
    const variants = await this.orders.variantsOf(scope, wanted);
    return (goods) => variants.get(variantKeyOf(goods))?.name ?? null;
  }
}
