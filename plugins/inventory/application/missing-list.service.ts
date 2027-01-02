import {
  type MissingCarrierAccount,
  type MissingKind,
  type MissingTotalView,
  type MissingUnitsOrder,
  type MissingUnitsPage,
  type MissingUnitsView,
  stockHistoryCursorOf,
  type TenantScope,
} from '@cod/shared';
import type { MissingRow, MissingTotal, MissingUnits } from '../domain/ports/missing-list.port';
import type { PastStores } from '../domain/ports/past-stores.port';
import type { VisibleOrders } from '../domain/ports/stock-desk.port';
import type { EntryPosition, PageWindow, StockReach } from '../domain/ports/stock-reads.port';
import { pageWithin } from './page-within';
import { rowStoreOf } from './row-store';
import { totalViewOf } from './stock-summary.service';

export interface MissingListPorts {
  readonly missing: MissingUnits;
  readonly visibleOrders: VisibleOrders;
}

export interface MissingQuery {
  readonly kind: MissingKind;
  readonly carrierAccountId?: string;
}

type MissingSight = Pick<StockReach, 'storeIds' | 'pricedStoreIds'> & Pick<MissingUnitsPage, 'storeCount'> & PastStores;

const positionOf = ({ id, since }: MissingRow): EntryPosition => ({ id, recordedAt: since });

export class MissingListService {
  constructor(private readonly ports: MissingListPorts) {}

  async page(
    scope: TenantScope,
    sight: MissingSight,
    { kind, carrierAccountId }: MissingQuery,
    window: PageWindow<EntryPosition>,
  ): Promise<MissingUnitsPage> {
    const { missing, visibleOrders } = this.ports;
    const { storeIds, pricedStoreIds } = sight;
    const { rows, pageInfo } = await pageWithin<MissingRow, EntryPosition>(window, {
      read: (asked) => missing.longestFirst(scope, { storeIds, kind, carrierAccountId }, asked),
      positionOf,
      cursorOf: (row) => stockHistoryCursorOf(positionOf(row)),
    });
    const orderIds = [...new Set(rows.map(({ codOrderId }) => codOrderId))];
    const visible = orderIds.length === 0 ? new Set<string>() : await visibleOrders.among({ scope }, orderIds);
    const seesPrices = storeIds.every((storeId) => pricedStoreIds.has(storeId));
    const totals = await missing.totalsOf(scope, { storeIds, kind });
    return {
      storeCount: sight.storeCount,
      totals: totals.map((total) => missingTotalViewOf(total, seesPrices)),
      items: rows.map((row) => missingViewOf(row, visible, sight)),
      pageInfo,
    };
  }
}

const accountOf = ({
  carrierAccountId: id,
  carrierAccountName: name,
}: Pick<MissingRow, 'carrierAccountId' | 'carrierAccountName'>): MissingCarrierAccount | null =>
  id === null ? null : { id, name: name ?? '' };

const missingTotalViewOf = (total: MissingTotal, seesPrices: boolean): MissingTotalView => ({
  carrierAccount: accountOf(total),
  ...totalViewOf(total, seesPrices),
});

function missingViewOf(row: MissingRow, visible: ReadonlySet<string>, sight: MissingSight): MissingUnitsView {
  const { id, storeId, productId, variantId, title, name, sku, units, unitCost, since } = row;
  const value = unitCost === null ? null : String(BigInt(units) * BigInt(unitCost));
  return {
    ...{ id, productId, variantId, title, name, sku, units },
    ...rowStoreOf(storeId, sight),
    maySettle: sight.changeableStoreIds.has(storeId),
    since: since.toISOString(),
    carrierAccount: accountOf(row),
    order: visible.has(row.codOrderId) ? orderOf(row) : null,
    ...(sight.pricedStoreIds.has(storeId) ? { value } : {}),
  };
}

const orderOf = ({
  codOrderId: id,
  orderNumber,
  returnId,
  parcelId,
  trackingNumber,
}: MissingRow): MissingUnitsOrder => ({ id, orderNumber, returnId, parcelId, trackingNumber });
