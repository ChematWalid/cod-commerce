import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { In, type SelectQueryBuilder } from 'typeorm';
import type {
  EntryPosition,
  HistoryEntry,
  HistoryFilter,
  PageWindow,
  StockHistory,
  TransferSide,
} from '../domain/ports/stock-reads.port';
import { InventoryMovementEntity } from './inventory-movement.entity';

type StoredIds = Record<'variantId' | 'productId', number | null>;
type RawEntry = Omit<HistoryEntry, keyof StoredIds> & StoredIds;
type Movements = SelectQueryBuilder<InventoryMovementEntity>;
type StoreFilter = Omit<HistoryFilter, 'storeIds' | 'packagingStoreIds'> & {
  readonly storeId: string;
  readonly seesPackaging: boolean;
};

type HistoryWindow = PageWindow<EntryPosition>;

const COLUMNS = [
  'id',
  'recordedAt',
  'storeId',
  'productId',
  'variantId',
  'packagingId',
  'itemName',
  'itemSku',
  'bucket',
  'direction',
  'quantity',
  'reason',
  'unitCost',
  'previousUnitCost',
  'isAlreadyPaid',
  'note',
  'actorId',
  'codOrderId',
  'parcelId',
  'returnId',
  'locationId',
  'closedLocationId',
  'transferId',
] as const satisfies readonly (keyof InventoryMovementEntity)[];

const idOf = (stored: number | null): string | null => (stored === null ? null : String(stored));

const byNewest = (one: HistoryEntry, other: HistoryEntry): number =>
  other.recordedAt.getTime() - one.recordedAt.getTime() || (BigInt(other.id) > BigInt(one.id) ? 1 : -1);

const indexedApart = (filter: StoreFilter): readonly StoreFilter[] =>
  filter.reasons === undefined || filter.variantId !== undefined
    ? [filter]
    : [...new Set(filter.reasons)].map((reason) => ({ ...filter, reasons: [reason] }));

@Injectable()
export class StockHistoryQuery implements StockHistory {
  private readonly movements: TenantRepository<InventoryMovementEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.movements = repositories.for(InventoryMovementEntity);
  }

  async newestFirst(
    scope: TenantScope,
    { storeIds, packagingStoreIds, ...filter }: HistoryFilter,
    window: HistoryWindow,
  ): Promise<readonly HistoryEntry[]> {
    const entries: HistoryEntry[] = [];
    const ofStores = storeIds.flatMap((storeId) =>
      indexedApart({ ...filter, storeId, seesPackaging: packagingStoreIds.has(storeId) }),
    );
    for (const each of ofStores) {
      const rows = await this.ofStoreSelect(scope, each, window).getRawMany<RawEntry>();
      entries.push(...rows.map((row) => ({ ...row, productId: idOf(row.productId), variantId: idOf(row.variantId) })));
    }
    const newestFirst = entries.sort(byNewest);
    return window.before === undefined ? newestFirst.slice(0, window.limit) : newestFirst.slice(-window.limit);
  }

  sidesOf(scope: TenantScope, entries: readonly HistoryEntry[]): Promise<readonly TransferSide[]> {
    if (entries.length === 0) return Promise.resolve([]);
    return this.movements.find(scope, {
      where: {
        recordedAt: In(entries.map(({ recordedAt }) => recordedAt)),
        storeId: In(entries.map(({ storeId }) => storeId)),
        variantId: In(entries.flatMap(({ variantId }) => variantId ?? [])),
        transferId: In(entries.map(({ transferId }) => transferId)),
      },
    });
  }

  ofStoreSelect(scope: TenantScope, filter: StoreFilter, { after, before, limit }: HistoryWindow): Movements {
    const [direction, beyond] = before === undefined ? (['DESC', '<'] as const) : (['ASC', '>'] as const);
    const position = after ?? before;
    const matching = this.matching(scope, filter)
      .leftJoin(
        'cod_order',
        'ordered',
        `ordered.id = movement."codOrderId" AND ordered."businessId" = movement."businessId"
         AND ordered."storeId" = movement."storeId"`,
      )
      .select('ordered.orderNumber', 'orderNumber')
      .orderBy('movement.recordedAt', direction)
      .addOrderBy('movement.id', direction)
      .limit(limit);
    for (const column of COLUMNS) matching.addSelect(`movement.${column}`, column);
    if (position === undefined) return matching;
    return matching.andWhere(
      `(movement.recordedAt, movement.id) ${beyond} (CAST(:positionAt AS timestamptz), CAST(:positionId AS bigint))`,
      { positionAt: position.recordedAt, positionId: position.id },
    );
  }

  private matching(
    scope: TenantScope,
    { storeId, seesPackaging, productId, variantId, locationId, reasons, direction, from, before }: StoreFilter,
  ): Movements {
    const matching = tenantQuery(scope, this.movements, 'movement').andWhere('movement.storeId = :storeId', {
      storeId,
    });
    if (!seesPackaging) matching.andWhere('movement.packagingId IS NULL');
    if (productId !== undefined) matching.andWhere('movement.productId = :productId', { productId });
    if (variantId !== undefined) matching.andWhere('movement.variantId = :variantId', { variantId });
    if (locationId !== undefined) matching.andWhere('movement.locationId = :locationId', { locationId });
    if (reasons?.length === 1) matching.andWhere('movement.reason = :reason', { reason: reasons[0] });
    else if (reasons !== undefined) matching.andWhere('movement.reason = ANY(:reasons)', { reasons: [...reasons] });
    if (direction !== undefined) matching.andWhere('movement.direction = :direction', { direction });
    if (from !== undefined) matching.andWhere('movement.recordedAt >= :from', { from });
    if (before !== undefined) matching.andWhere('movement.recordedAt < :before', { before });
    return matching;
  }
}
