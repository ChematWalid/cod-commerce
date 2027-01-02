import { ACTIVITY_ACTIONS, type StockReason } from '@cod/shared';
import type { Movement } from '../domain/movement-types';
import type {
  StockActivity,
  StockCaller,
  StockDeskPorts,
  StockItem,
  StockVariant,
} from '../domain/ports/stock-desk.port';
import type { CountReach } from '../domain/ports/movement-recorder.port';
import type { MovementRecorder } from './movement-recorder.service';

export interface CountedItem {
  readonly item: StockItem;
  readonly variant: StockVariant;
}

export interface GoodsReceived {
  readonly quantity: number;
  readonly price?: number;
  readonly lowQuantity?: number | null;
  readonly reason?: 'received' | 'stock_count';
  readonly isAlreadyPaid?: boolean;
  readonly locationId?: string | undefined;
  readonly countsEveryLocation?: boolean;
}

interface MoreOnMovement {
  readonly note: string | null;
  readonly previousUnitCost?: number | null;
  readonly isAlreadyPaid?: boolean;
  readonly locationId: string | undefined;
  readonly countsEveryLocation?: boolean;
  readonly answers?: CountReach['answers'];
}

export class StockItemWriter {
  constructor(
    private readonly ports: Pick<StockDeskPorts, 'items' | 'activity'>,
    private readonly recorder: MovementRecorder,
  ) {}

  async write(caller: StockCaller, counted: CountedItem, goods: GoodsReceived): Promise<void> {
    const price = goods.price ?? counted.item.unitCost;
    const isPriceChanged = price !== counted.item.unitCost;
    if (isPriceChanged) await this.changePrice(caller, counted, price);
    await this.changeLowLevel(caller, counted, goods.lowQuantity);

    const movement = movementOf(goods, isPriceChanged);
    if (movement === null) return;
    await this.record(caller, { item: { ...counted.item, unitCost: price }, variant: counted.variant }, movement, {
      note: null,
      locationId: goods.locationId,
      countsEveryLocation: goods.countsEveryLocation ?? false,
      previousUnitCost: isPriceChanged ? counted.item.unitCost : null,
      isAlreadyPaid: goods.isAlreadyPaid ?? false,
    });
    if (movement.reason === 'received') {
      await this.log(caller, counted, ACTIVITY_ACTIONS.STOCK_ADDED, 'Stock added');
    }
    if (movement.reason === 'stock_count') await this.adjusted(caller, counted.variant, movement.reason);
  }

  damagedCounted({ scope, storeId }: StockCaller, { variantId, name, sku }: StockVariant): Promise<void> {
    return this.ports.items.counted(scope, { storeId, variantId, name, sku }, 'damaged');
  }

  adjusted(caller: StockCaller, variant: StockActivity['variant'], reason: StockReason): Promise<void> {
    const action = ACTIVITY_ACTIONS.STOCK_ADJUSTED;
    return this.ports.activity.record(caller, { action, variant, summary: `Stock adjusted: ${variant.name}`, reason });
  }

  async record(
    { scope, storeId, actorId }: StockCaller,
    { item, variant }: CountedItem,
    movement: Movement,
    { locationId, countsEveryLocation = false, answers, ...more }: MoreOnMovement,
  ): Promise<void> {
    const { variantId, name, sku } = variant;
    const draft = {
      ...movement,
      ...more,
      item: { storeId, variantId, name, sku },
      unitCost: item.unitCost,
      links: locationId === undefined || movement.bucket !== 'shelf' ? {} : { locationId },
      actorId,
    };
    await this.recorder.record(scope, draft, { countsEveryLocation, answers });
  }

  private async changePrice(caller: StockCaller, counted: CountedItem, unitCost: number | null): Promise<void> {
    await this.ports.items.change(caller, counted.item.id, { unitCost });
    await this.log(caller, counted, ACTIVITY_ACTIONS.BUY_PRICE_CHANGED, 'Purchase price changed');
  }

  private async changeLowLevel(
    caller: StockCaller,
    counted: CountedItem,
    lowQuantity: number | null | undefined,
  ): Promise<void> {
    if (lowQuantity === undefined || lowQuantity === counted.item.lowQuantity) return;
    await this.ports.items.change(caller, counted.item.id, { lowQuantity });
    await this.log(caller, counted, ACTIVITY_ACTIONS.LOW_STOCK_CHANGED, 'Low-stock alert changed');
  }

  private log(
    caller: StockCaller,
    { variant }: CountedItem,
    action: (typeof ACTIVITY_ACTIONS)['STOCK_ADDED' | 'BUY_PRICE_CHANGED' | 'LOW_STOCK_CHANGED'],
    what: string,
  ): Promise<void> {
    return this.ports.activity.record(caller, { action, variant, summary: `${what}: ${variant.name}` });
  }
}

function movementOf({ quantity, reason }: GoodsReceived, isPriceChanged: boolean): Movement | null {
  const bucket = 'shelf';
  if (quantity > 0) return { reason: reason ?? 'received', bucket, direction: 'in', quantity };
  if (quantity < 0) return { reason: 'stock_count', bucket, direction: 'out', quantity: -quantity };
  if (reason !== undefined) return { reason, bucket, direction: 'none', quantity: 0 };
  return isPriceChanged ? { reason: 'price_change', bucket, direction: 'none', quantity: 0 } : null;
}
