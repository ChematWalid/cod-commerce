import {
  type StockEntryOrder,
  type StockEntryView,
  stockHistoryCursorOf,
  type StockHistoryPage,
  type TenantScope,
} from '@cod/shared';
import { entryKindOf } from '../domain/entry-kind';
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
import { pageWithin } from './page-within';

export interface StockHistoryPorts {
  readonly history: StockHistory;
  readonly visibleOrders: VisibleOrders;
  readonly members: MemberNames;
}

interface Known {
  readonly orderIds: ReadonlySet<string>;
  readonly names: ReadonlyMap<number, string>;
  readonly pricedStoreIds: ReadonlySet<string>;
}

const distinct = <T>(values: readonly (T | null)[]): T[] => [
  ...new Set(values.filter((value): value is T & {} => value !== null)),
];

export class StockHistoryService {
  constructor(private readonly ports: StockHistoryPorts) {}

  async page(
    scope: TenantScope,
    { storeIds, pricedStoreIds }: StockReach,
    filter: Omit<HistoryFilter, 'storeIds'>,
    window: PageWindow<EntryPosition>,
  ): Promise<StockHistoryPage> {
    const { rows: entries, pageInfo } = await pageWithin<HistoryEntry, EntryPosition>(window, {
      read: (asked) => this.ports.history.newestFirst(scope, { ...filter, storeIds }, asked),
      positionOf: (entry) => entry,
      cursorOf: stockHistoryCursorOf,
    });
    const orderIds = await this.visibleAmong(scope, distinct(entries.map(({ codOrderId }) => codOrderId)));
    const names = await this.ports.members.namesOf(scope, distinct(entries.map(({ actorId }) => actorId)));
    return {
      items: entries.map((entry) => entryViewOf(entry, { orderIds, names, pricedStoreIds })),
      pageInfo,
    };
  }

  private async visibleAmong(scope: TenantScope, orderIds: readonly string[]): Promise<ReadonlySet<string>> {
    return orderIds.length === 0 ? new Set() : this.ports.visibleOrders.among({ scope }, orderIds);
  }
}

function entryViewOf(entry: HistoryEntry, { orderIds, names, pricedStoreIds }: Known): StockEntryView {
  const { id, storeId, productId, variantId, itemName, itemSku, reason, bucket, direction, note, actorId } = entry;
  const kind = entryKindOf(entry);
  return {
    ...{ id, storeId, productId, variantId, itemName, itemSku, kind, reason, bucket, direction, note },
    recordedAt: entry.recordedAt.toISOString(),
    quantity: kind === 'units' ? entry.quantity : null,
    member: actorId === null ? null : { id: String(actorId), name: names.get(actorId) ?? null },
    order: orderOf(entry, orderIds),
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
