import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { StockedOrder } from '../domain/ports/order-stock.port';
import type { GoodsBack, GoodsBackBook } from '../domain/ports/return-stock.port';
import { GoodsBackEntity } from './goods-back.entity';

@Injectable()
export class GoodsBackRepository implements GoodsBackBook {
  private readonly goods: TenantRepository<GoodsBackEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.goods = repositories.for(GoodsBackEntity);
  }

  ofOrder(scope: TenantScope, { codOrderId, storeId }: StockedOrder): Promise<readonly GoodsBack[]> {
    return this.goods.find(scope, { where: { codOrderId, storeId } });
  }

  async add(scope: TenantScope, { codOrderId, storeId }: StockedOrder, goods: GoodsBack): Promise<void> {
    await this.goods.insert(scope, { ...goods, id: this.ids.next(), codOrderId, storeId });
  }
}
