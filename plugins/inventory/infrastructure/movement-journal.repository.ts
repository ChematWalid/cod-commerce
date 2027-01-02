import { type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { StockReason, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type {
  ItemRef,
  JournalledMovement,
  MovementJournal,
  PackagingRef,
} from '../domain/ports/movement-recorder.port';
import type { StockedOrder } from '../domain/ports/order-stock.port';
import { InventoryMovementEntity } from './inventory-movement.entity';

const REASONS_OF_CORRECTIONS: readonly StockReason[] = ['return_reversed', 'parcel_lost_reversed'];

const identityOf = (item: ItemRef | PackagingRef) =>
  'packagingId' in item
    ? { packagingId: item.packagingId, variantId: null, itemSku: null }
    : { packagingId: null, variantId: item.variantId, itemSku: item.sku };

@Injectable()
export class MovementJournalRepository implements MovementJournal {
  private readonly movements: TenantRepository<InventoryMovementEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.movements = repositories.for(InventoryMovementEntity);
  }

  inTransaction(scope: TenantScope): boolean {
    return this.movements.inTransaction(scope);
  }

  async leftAsCounted(scope: TenantScope, { codOrderId, storeId }: StockedOrder) {
    const rows = await this.movements.find(scope, {
      where: { codOrderId, storeId, quantity: 0, reason: In([...REASONS_OF_CORRECTIONS]) },
      order: { recordedAt: 'ASC', id: 'ASC' },
    });
    return rows.flatMap(({ endId, itemName: name, bucket }) =>
      endId === null || bucket === 'carrier' ? [] : [{ endId, name, bucket }],
    );
  }

  async append(scope: TenantScope, { item, links, corrects, ...movement }: JournalledMovement): Promise<void> {
    const { storeId, name: itemName } = item;
    const correction = { correctsMovementId: corrects?.movementId ?? null, correctedUnits: corrects?.units ?? null };
    await this.movements.insert(scope, {
      ...movement,
      ...links,
      ...correction,
      ...identityOf(item),
      storeId,
      itemName,
    });
  }
}
