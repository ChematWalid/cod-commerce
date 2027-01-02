import { LOCATIONS_TO_CHOOSE_MIN, type StockEntryLocation, type TenantScope } from '@cod/shared';
import type { StoreLocations } from '../domain/ports/locations.port';
import type { HistoryEntry, StockHistory, TransferSide } from '../domain/ports/stock-reads.port';

export interface EntryLocationPorts {
  readonly locations: Pick<StoreLocations, 'ofStore'>;
  readonly history: Pick<StockHistory, 'sidesOf'>;
}

const isTransfer = ({ reason }: HistoryEntry): boolean => reason === 'transfer';

type Names = ReadonlyMap<string, string>;

export async function entryLocations(
  ports: EntryLocationPorts,
  scope: TenantScope,
  entries: readonly HistoryEntry[],
  placedStoreIds: ReadonlySet<string>,
): Promise<ReadonlyMap<string, StockEntryLocation>> {
  const names = await namesOfStoresWithTwo(ports, scope, entries, placedStoreIds);
  const shown = entries.filter(({ storeId, locationId }) => names.has(storeId) && locationId !== null);
  const sides = await ports.history.sidesOf(scope, shown.filter(isTransfer));
  return new Map(shown.map((entry) => [entry.id, locationOf(entry, names.get(entry.storeId) ?? new Map(), sides)]));
}

async function namesOfStoresWithTwo(
  { locations }: EntryLocationPorts,
  scope: TenantScope,
  entries: readonly HistoryEntry[],
  placedStoreIds: ReadonlySet<string>,
): Promise<ReadonlyMap<string, Names>> {
  const names = new Map<string, Names>();
  for (const storeId of new Set(entries.map((entry) => entry.storeId))) {
    if (!placedStoreIds.has(storeId)) continue;
    const found = await locations.ofStore({ scope, storeId });
    if (found.length >= LOCATIONS_TO_CHOOSE_MIN) names.set(storeId, new Map(found.map(({ id, name }) => [id, name])));
  }
  return names;
}

function locationOf(entry: HistoryEntry, names: Names, sides: readonly TransferSide[]): StockEntryLocation {
  const nameOf = (id: string | null | undefined): string => names.get(id ?? '') ?? '';
  const sideOf = (direction: 'in' | 'out'): string =>
    nameOf(sides.find((side) => side.transferId === entry.transferId && side.direction === direction)?.locationId);
  return {
    name: nameOf(entry.locationId),
    transfer: !isTransfer(entry) ? null : { from: sideOf('out'), to: sideOf('in') },
    closed: entry.closedLocationId === null ? null : nameOf(entry.closedLocationId),
  };
}
