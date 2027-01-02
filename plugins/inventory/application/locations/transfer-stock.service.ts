import {
  ACTIVITY_ACTIONS as A,
  type ConsolidateStockBody,
  type StockReason,
  type TenantScope,
  type TransferStockBody,
} from '@cod/shared';
import { CONSOLIDATED_MOVES_AT_ONCE_MAX } from '../../domain/constants';
import { StockItemNotFoundError } from '../../domain/errors';
import { LocationClosedError, LocationNotFoundError } from '../../domain/locations/errors';
import type { StockLocation } from '../../domain/locations/stock-location';
import type { CountedVariant, LocationActivityLog, StoreLocations, UnitsAway } from '../../domain/ports/locations.port';
import type { ItemRef, MovementDraft } from '../../domain/ports/movement-recorder.port';
import type {
  CountedShelf,
  StockActivityLog,
  StockCaller,
  StockItem,
  StockItemBook,
  StockProducts,
  StockRequest,
  StockRequests,
} from '../../domain/ports/stock-desk.port';
import { claimRequest } from '../repeated-request';
import type { LocationBook, LockedPlaces, UnitsMoved } from './location-book.service';

const TRANSFER = 'transfer' satisfies StockReason;

export interface TransferPorts {
  readonly products: Pick<StockProducts, 'keptVariantsOf'>;
  readonly shelf: Pick<CountedShelf, 'lock'>;
  readonly items: Pick<StockItemBook, 'ofVariants'>;
  readonly book: Pick<LocationBook, 'lockPlaces' | 'move'>;
  readonly locations: Pick<StoreLocations, 'ofStore'>;
  readonly away: UnitsAway;
  readonly movements: { record(scope: TenantScope, draft: MovementDraft): Promise<void> };
  readonly requests: StockRequests;
  readonly activity: StockActivityLog & LocationActivityLog;
  readonly nextId: () => string;
  readonly now: () => Date;
}

interface Transfer extends UnitsMoved {
  readonly transferId: string;
  readonly item: ItemRef;
  readonly unitCost: number | null;
}

interface StepTaken {
  readonly movedCount: number;
  readonly unfinishedCount: number;
}

export class TransferStockService {
  constructor(private readonly ports: TransferPorts) {}

  async transfer(caller: StockCaller, body: TransferStockBody, request: StockRequest): Promise<'moved' | 'repeated'> {
    const { id: transferId, isRepeated } = await claimRequest(this.ports, caller, request);
    if (isRepeated) return 'repeated';
    const { variantId, fromLocationId, toLocationId, quantity } = body;
    const variant = (await this.ports.products.keptVariantsOf(caller, [variantId])).get(variantId);
    if (variant === undefined) throw new StockItemNotFoundError();
    const counted = (await this.lockCounted(caller, [variantId])).get(variantId);
    if (counted === undefined) throw new StockItemNotFoundError();
    const { name, sku } = variant;
    const item = { storeId: caller.storeId, variantId, name, sku };
    const units = { variantId, fromId: fromLocationId, toId: toLocationId, quantity };
    const places = await this.ports.book.lockPlaces(caller, [variantId]);
    await this.move(caller, places, [{ ...units, transferId, item, unitCost: counted.unitCost }]);
    await this.ports.activity.record(caller, {
      action: A.STOCK_TRANSFERRED,
      variant,
      summary: `Stock moved between locations: ${name}`,
      moved: { transferId, fromLocationId, toLocationId, quantity },
    });
    return 'moved';
  }

  async consolidate(caller: StockCaller, { toLocationId: toId }: ConsolidateStockBody): Promise<number> {
    const target = await this.openLocation(caller, toId);
    const away = await this.ports.away.countedVariantsAwayFrom(caller, target);
    if (away.length === 0) return 0;
    const step = away.slice(0, CONSOLIDATED_MOVES_AT_ONCE_MAX);
    const { movedCount, unfinishedCount } = await this.bringTo(caller, toId, step);
    if (movedCount > 0) {
      const { name } = target;
      const summary = `Stock brought together at one location: ${name}`;
      await this.ports.activity.recordLocation(caller, {
        ...{ action: A.STOCK_CONSOLIDATED, locationId: toId, name, summary },
      });
    }
    return away.length - step.length + unfinishedCount;
  }

  private async bringTo(caller: StockCaller, toId: string, variants: readonly CountedVariant[]): Promise<StepTaken> {
    const variantIds = variants.map(({ variantId }) => variantId);
    const counted = await this.lockCounted(caller, variantIds);
    const kept = await this.ports.products.keptVariantsOf(caller, variantIds);
    const places = await this.ports.book.lockPlaces(caller, [...counted.keys()]);
    const transfers = variants.flatMap(({ variantId, sku }) => {
      const item = { storeId: caller.storeId, variantId, name: kept.get(variantId)?.name ?? sku, sku };
      const unitCost = counted.get(variantId)?.unitCost ?? null;
      return [...(places.units.get(variantId) ?? [])]
        .filter(([fromId, quantity]) => fromId !== toId && quantity > 0)
        .map(([fromId, quantity]) => ({ variantId, item, unitCost, fromId, toId, quantity }));
    });
    const now = transfers.slice(0, CONSOLIDATED_MOVES_AT_ONCE_MAX);
    const later = transfers.slice(CONSOLIDATED_MOVES_AT_ONCE_MAX);
    await this.move(
      caller,
      places,
      now.map((transfer) => ({ ...transfer, transferId: this.ports.nextId() })),
    );
    return { movedCount: now.length, unfinishedCount: new Set(later.map(({ variantId }) => variantId)).size };
  }

  private async openLocation(caller: StockCaller, locationId: string): Promise<StockLocation> {
    const location = (await this.ports.locations.ofStore(caller)).find(({ id }) => id === locationId);
    if (location === undefined) throw new LocationNotFoundError();
    if (!location.isOpen) throw new LocationClosedError();
    return location;
  }

  private async lockCounted(
    caller: StockCaller,
    variantIds: readonly string[],
  ): Promise<ReadonlyMap<string, StockItem>> {
    const counted = await this.ports.shelf.lock(caller.scope, variantIds);
    const items = await this.ports.items.ofVariants(caller, variantIds);
    return new Map(items.filter(({ variantId }) => counted.has(variantId)).map((item) => [item.variantId, item]));
  }

  private async move(caller: StockCaller, places: LockedPlaces, transfers: readonly Transfer[]): Promise<void> {
    await this.ports.book.move(caller, places, transfers);
    const { scope, actorId } = caller;
    for (const { transferId, item, unitCost, quantity, fromId, toId } of transfers) {
      const recordedAt = this.ports.now();
      const moved = { item, unitCost, actorId, quantity, recordedAt, reason: TRANSFER, bucket: 'shelf' } as const;
      await this.ports.movements.record(scope, {
        ...moved,
        direction: 'out',
        links: { transferId, locationId: fromId },
      });
      await this.ports.movements.record(scope, { ...moved, direction: 'in', links: { transferId, locationId: toId } });
    }
  }
}
