import {
  type StockEntryLocation,
  type StockEntryOrder,
  type StockEntryView,
  stockHistoryCursorOf,
  type StockHistoryPage,
  type TenantScope,
} from '@cod/shared';
import { canBeCorrected } from '../domain/entry-correction';
import { entryKindOf } from '../domain/entry-kind';
import type { StoreLocations } from '../domain/ports/locations.port';
import type { VisibleOrders } from '../domain/ports/stock-desk.port';
import type { StockEntries } from '../domain/ports/stock-entries.port';
import type {
  EntryPosition,
  HistoryEntry,
  HistoryFilter,
  MemberNames,
  OrderNumbers,
  PageWindow,
  StockHistory,
  StockReach,
} from '../domain/ports/stock-reads.port';
import { otherOptions } from './other-options';
import { entryLocations } from './entry-locations';
import { pageWithin } from './page-within';

export interface StockHistoryPorts {
  readonly entries: Pick<StockEntries, 'correctedUnitsOf'>;
  readonly history: StockHistory;
  readonly visibleOrders: VisibleOrders;
  readonly members: MemberNames;
  readonly locations: Pick<StoreLocations, 'ofStore'>;
  readonly orders: OrderNumbers;
}

interface Known {
  readonly orderIds: ReadonlySet<string>;
  readonly numbersCounted: ReadonlyMap<string, string | null>;
  readonly names: ReadonlyMap<number, string>;
  readonly pricedStoreIds: ReadonlySet<string>;
  readonly locations: ReadonlyMap<string, StockEntryLocation>;
  readonly corrected: ReadonlyMap<string, number>;
  readonly others: ReadonlyMap<string, string>;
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
    const countedIds = entries
      .flatMap(({ countedShipments }) => countedShipments ?? [])
      .map(({ codOrderId }) => codOrderId);
    const corrected = await this.ports.entries.correctedUnitsOf(scope, entries.filter(canBeCorrected));
    const orderIds = await this.visibleAmong(
      scope,
      distinct([...entries.map(({ codOrderId }) => codOrderId), ...countedIds]),
    );
    const numbersCounted = countedIds.length === 0 ? new Map() : await this.ports.orders.numbersOf(scope, countedIds);
    const names = await this.ports.members.namesOf(scope, distinct(entries.map(({ actorId }) => actorId)));
    const locations = await entryLocations(this.ports, scope, entries, placedStoreIds);
    const others = await otherOptions(this.ports.history, scope, entries);
    return {
      items: entries.map((entry) =>
        entryViewOf(entry, { orderIds, numbersCounted, names, pricedStoreIds, locations, corrected, others }),
      ),
      pageInfo,
    };
  }

  private async visibleAmong(scope: TenantScope, orderIds: readonly string[]): Promise<ReadonlySet<string>> {
    return orderIds.length === 0 ? new Set() : this.ports.visibleOrders.among({ scope }, orderIds);
  }
}

function entryViewOf(entry: HistoryEntry, known: Known): StockEntryView {
  const { orderIds, names, pricedStoreIds, locations, others } = known;
  const { id, storeId, productId, variantId, packagingId, itemName, itemSku, actorId } = entry;
  const { reason, bucket, direction, note } = entry;
  const kind = entryKindOf(entry);
  const location = locations.get(id);
  const otherOption = others.get(id);
  return {
    ...{ id, storeId, productId, variantId, packagingId, itemName, itemSku },
    ...{ kind, reason, bucket, direction, note },
    ...correctionFactsOf(entry, known),
    recordedAt: entry.recordedAt.toISOString(),
    quantity: kind === 'units' ? entry.quantity : null,
    member: actorId === null ? null : { id: String(actorId), name: names.get(actorId) ?? null },
    order: orderOf(entry, orderIds),
    ...(location === undefined ? {} : { location }),
    ...(otherOption === undefined ? {} : { otherOption }),
    ...countedOf(entry, known),
    ...(pricedStoreIds.has(storeId) ? pricesOf(entry) : {}),
  };
}

function correctionFactsOf(
  entry: HistoryEntry,
  { corrected }: Known,
): Pick<StockEntryView, 'arrivedUnits' | 'correctedUnits'> {
  if (entry.correctedUnits !== null) return { correctedUnits: entry.correctedUnits };
  return canBeCorrected(entry) ? { arrivedUnits: entry.quantity + (corrected.get(entry.id) ?? 0) } : {};
}

const countedOf = (
  { countedShipments }: HistoryEntry,
  { orderIds, numbersCounted }: Known,
): Pick<StockEntryView, 'countedShipments'> =>
  countedShipments === null
    ? {}
    : {
        countedShipments: countedShipments.map(({ codOrderId: id, units, isCounted }) => ({
          order: orderIds.has(id) ? { id, orderNumber: numbersCounted.get(id) ?? null } : null,
          units,
          isCounted,
        })),
      };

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
