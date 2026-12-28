import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import { Inject, Injectable } from '@nestjs/common';
import type { StockCaller, StockRequest, StockRequests } from '../domain/ports/stock-desk.port';
import { InventoryEventKeyEntity } from './inventory-event-key.entity';

@Injectable()
export class StockRequestKeyRepository implements StockRequests {
  private readonly keys: TenantRepository<InventoryEventKeyEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.keys = repositories.for(InventoryEventKeyEntity);
  }

  async claim({ scope, storeId }: StockCaller, { key, bodyHash }: StockRequest) {
    const [id, eventKey] = [this.ids.next(), `request:${key}`];
    await this.keys.insertAbsent(scope, [{ id, storeId, eventKey, bodyHash, receivedAt: new Date() }]);
    const claimed = await this.keys.findOne(scope, { eventKey });
    return { isFirst: claimed?.id === id, bodyHash: claimed?.bodyHash ?? null };
  }
}
