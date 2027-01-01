import {
  type StockEntryLocation,
  type StockEntryOrder,
  type StockEntryView,
  stockHistoryCursorOf,
  type StockHistoryPage,
  type TenantScope,
} from '@cod/shared';
import { entryKindOf } from '../domain/entry-kind';
import type { StoreLocations } from '../domain/ports/locations.port';
import type { VisibleOrders } from '../domain/ports/stock-desk.port';
import type {
  EntryPosition,
  HistoryEntry,
  HistoryFilter,
  MemberNames,
  PageWindow,
  StockHistory,
  StockReach,
} from '../domain/ports/stock-reads.port';
import { entryLocations } from './entry-locations';
import { pageWithin } from './page-within';

export interface StockHistoryPorts {
  readonly history: StockHistory;
  readonly visibleOrders: VisibleOrders;
  readonly members: MemberNames;
  readonly locations: Pick<StoreLocations, 'ofStore'>;
}

interface Known {
  readonly orderIds: ReadonlySet<string>;
  readonly names: ReadonlyMap<number, string>;
  readonly pricedStoreIds: ReadonlySet<string>;
  readonly locations: ReadonlyMap<string, StockEntryLocation>;
}

const distinct = <T>(values: readonly (T | null)[]): T[] => [
  ...new Set(values.filter((value): value is T & {} => value !== null)),
];

export class StockHistoryService {
  constructor(private readonly ports: StockHistoryPorts) {}

  async page(
    scope: TenantScope,
    { storeIds, pricedStoreIds, placedStoreIds, packagingStoreIds }: StockReach,
    filter: Omit<HistoryFilter, 'storeIds' | 'packagingStoreIds'>,
    window: PageWindow<EntryPosition>,
  ): Promise<StockHistoryPage> {
    const { rows: entries, pageInfo } = await pageWithin<HistoryEntry, EntryPosition>(window, {
      read: (asked) => this.ports.history.newestFirst(scope, { ...filter, storeIds, packagingStoreIds }, asked),
      positionOf: (entry) => entry,
      cursorOf: stockHistoryCursorOf,
    });
    const orderIds = await this.visibleAmong(scope, distinct(entries.map(({ codOrderId }) => codOrderId)));
    const names = await this.ports.members.namesOf(scope, distinct(entries.map(({ actorId }) => actorId)));
    const locations = await entryLocations(this.ports, scope, entries, placedStoreIds);
    return {
      items: entries.map((entry) => entryViewOf(entry, { orderIds, names, pricedStoreIds, locations })),
      pageInfo,
    };
  }

  private async visibleAmong(scope: TenantScope, orderIds: readonly string[]): Promise<ReadonlySet<string>> {
    return orderIds.length === 0 ? new Set() : this.ports.visibleOrders.among({ scope }, orderIds);
  }
}

function entryViewOf(entry: HistoryEntry, { orderIds, names, pricedStoreIds, locations }: Known): StockEntryView {
  const { id, storeId, productId, variantId, packagingId, itemName, itemSku, actorId } = entry;
  const { reason, bucket, direction, note } = entry;
  const kind = entryKindOf(entry);
  const location = locations.get(id);
  return {
    ...{ id, storeId, productId, variantId, packagingId, itemName, itemSku },
    ...{ kind, reason, bucket, direction, note },
    recordedAt: entry.recordedAt.toISOString(),
    quantity: kind === 'units' ? entry.quantity : null,
    member: actorId === null ? null : { id: String(actorId), name: names.get(actorId) ?? null },
    order: orderOf(entry, orderIds),
    ...(location === undefined ? {} : { location }),
    ...(pricedStoreIds.has(storeId) ? pricesOf(entry) : {}),
  };
}

const pricesOf = ({ unitCost, previousUnitCost, isAlreadyPaid }: HistoryEntry) => ({
  price: unitCost,
  previousPrice: previousUnitCost,
  isAlreadyPaid,
});

const orderOf = (
  { codOrderId, orderNumber, parcelId, returnId }: HistoryEntry,
  visible: ReadonlySet<string>,
): StockEntryOrder | null =>
  codOrderId !== null && visible.has(codOrderId) ? { id: codOrderId, orderNumber, parcelId, returnId } : null;
