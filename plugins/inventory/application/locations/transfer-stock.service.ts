import {
  ACTIVITY_ACTIONS as A,
  type ConsolidateStockBody,
  type StockReason,
  type TenantScope,
  type TransferStockBody,
} from '@cod/shared';
import { CONSOLIDATED_AT_ONCE_MAX } from '../../domain/constants';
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
import type { LocationBook, UnitsMoved } from './location-book.service';

const TRANSFER = 'transfer' satisfies StockReason;

export interface TransferPorts {
  readonly products: Pick<StockProducts, 'variantsOf'>;
  readonly shelf: Pick<CountedShelf, 'lock'>;
  readonly items: Pick<StockItemBook, 'ofVariants'>;
  readonly book: Pick<LocationBook, 'atPlace' | 'move'>;
  readonly locations: Pick<StoreLocations, 'ofStore'>;
  readonly away: UnitsAway;
  readonly movements: { record(scope: TenantScope, draft: MovementDraft): Promise<void> };
  readonly requests: StockRequests;
  readonly activity: StockActivityLog & LocationActivityLog;
  readonly nextId: () => string;
}

interface Transfer extends Omit<UnitsMoved, 'variantId'> {
  readonly transferId: string;
  readonly item: ItemRef;
  readonly unitCost: number | null;
}

export class TransferStockService {
  constructor(private readonly ports: TransferPorts) {}

  async transfer(caller: StockCaller, body: TransferStockBody, request: StockRequest): Promise<void> {
    const { id: transferId, isRepeated } = await claimRequest(this.ports, caller, request);
    if (isRepeated) return;
    const { variantId, fromLocationId: fromId, toLocationId: toId, quantity } = body;
    const variant = (await this.ports.products.variantsOf(caller, [variantId])).get(variantId);
    if (variant === undefined) throw new StockItemNotFoundError();
    const counted = (await this.lockCounted(caller, [variantId])).get(variantId);
    if (counted === undefined) throw new StockItemNotFoundError();
    const { name, sku } = variant;
    const item = { storeId: caller.storeId, variantId, name, sku };
    await this.move(caller, { transferId, item, unitCost: counted.unitCost, fromId, toId, quantity });
    await this.ports.activity.record(caller, {
      action: A.STOCK_TRANSFERRED,
      variant,
      summary: `Stock moved between locations: ${name}`,
    });
  }

  async consolidate(caller: StockCaller, { toLocationId: toId }: ConsolidateStockBody): Promise<number> {
    const target = await this.openLocation(caller, toId);
    const away = await this.ports.away.countedVariantsAwayFrom(caller, target);
    if (away.length === 0) return 0;
    const step = away.slice(0, CONSOLIDATED_AT_ONCE_MAX);
    await this.bringTo(caller, toId, step);
    const { name } = target;
    await this.ports.activity.recordLocation(caller, { action: A.STOCK_CONSOLIDATED, locationId: toId, name });
    return away.length - step.length;
  }

  private async bringTo(caller: StockCaller, toId: string, variants: readonly CountedVariant[]): Promise<void> {
    const variantIds = variants.map(({ variantId }) => variantId);
    const counted = await this.lockCounted(caller, variantIds);
    const live = await this.ports.products.variantsOf(caller, variantIds);
    const places = await this.ports.book.atPlace(caller, [...counted.keys()]);
    for (const { variantId, sku } of variants) {
      const item = { storeId: caller.storeId, variantId, name: live.get(variantId)?.name ?? sku, sku };
      const unitCost = counted.get(variantId)?.unitCost ?? null;
      for (const [fromId, quantity] of places.get(variantId) ?? []) {
        if (fromId === toId || quantity <= 0) continue;
        await this.move(caller, { transferId: this.ports.nextId(), item, unitCost, fromId, toId, quantity });
      }
    }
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

  private async move(caller: StockCaller, { transferId, item, unitCost, ...units }: Transfer): Promise<void> {
    const { fromId, toId, quantity } = units;
    await this.ports.book.move(caller, { variantId: item.variantId, ...units });
    const { scope, actorId } = caller;
    const moved = { item, unitCost, actorId, quantity, reason: TRANSFER, bucket: 'shelf' } as const;
    await this.ports.movements.record(scope, {
      ...moved,
      direction: 'out',
      links: { transferId, locationId: fromId },
    });
    await this.ports.movements.record(scope, { ...moved, direction: 'in', links: { transferId, locationId: toId } });
  }
}
