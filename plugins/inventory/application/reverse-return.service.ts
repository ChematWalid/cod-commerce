import { DOMAIN_EVENT_NAMES, type TenantScope } from '@cod/shared';
import type { GoodsOut } from '../domain/goods-out';
import type { DamagedGoods, ItemRef, MovementDraft, StockItems } from '../domain/ports/movement-recorder.port';
import type { GoodsBook, OrderStockLocks } from '../domain/ports/order-stock.port';
import type { EventKeys, GoodsBack, GoodsBackBook } from '../domain/ports/return-stock.port';
import { movementsOfReversal } from '../domain/return-reversal';
import { type CountedPorts, countsNow } from './counts-now';
import type { HeardOrder } from './order-stock-sync.service';

export interface ReversedReturn extends HeardOrder {
  readonly returnId: string;
  readonly endId: string | null;
}

export interface ReverseReturnPorts extends CountedPorts {
  readonly orders: {
    sync(scope: TenantScope, order: HeardOrder, returnedVariantIds: readonly string[]): Promise<void>;
  };
  readonly keys: EventKeys;
  readonly locks: OrderStockLocks;
  readonly goods: Pick<GoodsBook, 'outOf'>;
  readonly back: Pick<GoodsBackBook, 'ofOrder' | 'reverse'>;
  readonly items: CountedPorts['items'] &
    Pick<StockItems, 'mended'> & { damagedOf(scope: TenantScope, item: ItemRef): Promise<DamagedGoods> };
  readonly movements: { record(scope: TenantScope, draft: MovementDraft): Promise<void> };
}

export class ReverseReturnService {
  constructor(private readonly ports: ReverseReturnPorts) {}

  async apply(scope: TenantScope, reversed: ReversedReturn): Promise<void> {
    const { orders, keys, locks, goods, back } = this.ports;
    const { returnId, storeId, at } = reversed;
    const { names } = await locks.order(scope, reversed);
    const moved = (await back.ofOrder(scope, reversed)).filter((row) => row.returnId === returnId);
    const variantIds = moved.map(({ variantId }) => variantId);
    await orders.sync(scope, reversed, variantIds);
    if (!(await keys.claim(scope, storeId, `${DOMAIN_EVENT_NAMES.ReturnReversed}:${returnId}`))) return;
    await this.ignoreTheReturn(scope, reversed);
    if (moved.length === 0) return;
    await back.reverse(scope, reversed, returnId, at);
    const sent = await goods.outOf(scope, reversed);
    const skus = await locks.stock(scope, variantIds);
    for (const row of moved) {
      const { variantId } = row;
      const sku = skus.get(variantId) ?? '';
      const item = { storeId, variantId, name: names.get(variantId) ?? sku, sku };
      await this.moveStock(scope, reversed, { item, row, sent: sent.get(variantId) });
    }
    await orders.sync(scope, reversed, variantIds);
  }

  private async ignoreTheReturn(scope: TenantScope, { returnId, storeId }: ReversedReturn): Promise<void> {
    await this.ports.keys.claim(scope, storeId, `${DOMAIN_EVENT_NAMES.ReturnProcessed}:${returnId}`);
  }

  private async moveStock(
    scope: TenantScope,
    { codOrderId, returnId, endId }: ReversedReturn,
    { item, row, sent }: { readonly item: ItemRef; readonly row: GoodsBack; readonly sent: GoodsOut | undefined },
  ): Promise<void> {
    const counts = await countsNow(this.ports, scope, item);
    if (counts === null) return;
    const damaged = await this.ports.items.damagedOf(scope, item);
    const { movements, mendedTaken } = movementsOfReversal(row, { ...damaged, counts });
    if (mendedTaken > 0) await this.ports.items.mended(scope, item, -mendedTaken);
    for (const movement of movements) {
      await this.ports.movements.record(scope, {
        ...movement,
        item,
        unitCost: sent?.unitCost ?? null,
        links: { codOrderId, parcelId: sent?.parcelId ?? null, returnId, endId },
        actorId: null,
      });
    }
  }
}
