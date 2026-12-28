import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { EventKeys } from '../domain/ports/return-stock.port';
import { InventoryEventKeyEntity } from './inventory-event-key.entity';

@Injectable()
export class InventoryEventKeyRepository implements EventKeys {
  private readonly keys: TenantRepository<InventoryEventKeyEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.keys = repositories.for(InventoryEventKeyEntity);
  }

  async claim(scope: TenantScope, storeId: string, eventKey: string): Promise<boolean> {
    const id = this.ids.next();
    await this.keys.insertAbsent(scope, [{ id, storeId, eventKey, receivedAt: new Date() }]);
    return (await this.keys.findOne(scope, { eventKey }))?.id === id;
  }
}
