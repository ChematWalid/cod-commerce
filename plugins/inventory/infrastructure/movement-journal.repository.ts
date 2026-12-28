import { type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { MovementJournal, RecordedMovement } from '../domain/ports/movement-recorder.port';
import { InventoryMovementEntity } from './inventory-movement.entity';

@Injectable()
export class MovementJournalRepository implements MovementJournal {
  private readonly movements: TenantRepository<InventoryMovementEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.movements = repositories.for(InventoryMovementEntity);
  }

  inTransaction(scope: TenantScope): boolean {
    return this.movements.inTransaction(scope);
  }

  async append(scope: TenantScope, { item, links, ...movement }: RecordedMovement): Promise<void> {
    const { storeId, variantId, name: itemName, sku: itemSku } = item;
    await this.movements.insert(scope, { ...movement, ...links, storeId, variantId, itemName, itemSku });
  }
}
