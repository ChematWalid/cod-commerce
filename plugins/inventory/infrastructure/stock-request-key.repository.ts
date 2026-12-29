import { bodyHashOf } from '@cod/plugin-order-ops';
import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import { Inject, Injectable } from '@nestjs/common';
import type { RequestClaim, StockCaller, StockRequest, StockRequests } from '../domain/ports/stock-desk.port';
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

  async claim({ scope, storeId }: StockCaller, { key, target, body }: StockRequest): Promise<RequestClaim> {
    const [id, eventKey, bodyHash] = [this.ids.next(), `request:${key}`, bodyHashOf(`${storeId}:${target}`, body)];
    await this.keys.insertAbsent(scope, [{ id, storeId, eventKey, bodyHash, receivedAt: new Date() }]);
    const claimed = await this.keys.findOne(scope, { eventKey });
    if (claimed?.id === id) return 'first';
    return claimed?.bodyHash === bodyHash ? 'repeated' : 'reused';
  }
}
