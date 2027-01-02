import { type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { In, MoreThanOrEqual } from 'typeorm';
import type { StoreScope } from '../domain/ports/stock-desk.port';
import type { StockEntries, StockEntry, StockEntryKey } from '../domain/ports/stock-entries.port';
import { InventoryMovementEntity } from './inventory-movement.entity';

@Injectable()
export class StockEntriesQuery implements StockEntries {
  private readonly movements: TenantRepository<InventoryMovementEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.movements = repositories.for(InventoryMovementEntity);
  }

  async find({ scope, storeId }: StoreScope, { id, recordedAt }: StockEntryKey): Promise<StockEntry | null> {
    const row = await this.movements.findOne(scope, { recordedAt, id, storeId, reason: 'received', direction: 'in' });
    if (row === null) return null;
    const { variantId, itemName: name, itemSku: sku, locationId, shelfCounts } = row;
    if (variantId === null || sku === null || locationId === null || shelfCounts === null) return null;
    const { quantity, unitCost, isAlreadyPaid } = row;
    return {
      id,
      recordedAt,
      storeId,
      variantId,
      name,
      sku,
      quantity,
      unitCost,
      isAlreadyPaid,
      locationId,
      shelfCounts,
    };
  }

  async correctedUnitsOf(
    scope: TenantScope,
    entries: Parameters<StockEntries['correctedUnitsOf']>[1],
  ): Promise<ReadonlyMap<string, number>> {
    const units = new Map<string, number>();
    if (entries.length === 0) return units;
    const oldest = new Date(Math.min(...entries.map(({ recordedAt }) => recordedAt.getTime())));
    const corrections = await this.movements.find(scope, {
      where: {
        storeId: In([...new Set(entries.map(({ storeId }) => storeId))]),
        correctsMovementId: In(entries.map(({ id }) => id)),
        recordedAt: MoreThanOrEqual(oldest),
      },
    });
    for (const { correctsMovementId, correctedUnits } of corrections) {
      if (correctsMovementId === null || correctedUnits === null) continue;
      units.set(correctsMovementId, (units.get(correctsMovementId) ?? 0) + correctedUnits);
    }
    return units;
  }
}
