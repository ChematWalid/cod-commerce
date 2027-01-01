import type { TenantScope, UndoneStock } from '@cod/shared';
import type { DispatchedParcel, GoodsOut } from '../domain/goods-out';
import { lossOf } from '../domain/lost-goods';
import type { CountedBucket, DamagedGoods, ItemRef } from '../domain/ports/movement-recorder.port';
import type { GoodsBook, LostPlaces, StockedOrder } from '../domain/ports/order-stock.port';
import type { GoodsBack, GoodsBackBook } from '../domain/ports/return-stock.port';
import { movementsOfReversal, type StockNow } from '../domain/return-reversal';
import { undoneStockOf } from '../domain/undone-stock';
import { type CountedPorts, countsNow } from './counts-now';

export interface CountedStock {
  readonly name: string;
  readonly bucket: CountedBucket;
}

export interface OrderInSight {
  namesOf(scope: TenantScope, order: StockedOrder): Promise<ReadonlyMap<string, string | null>>;
  parcelOf(scope: TenantScope, order: StockedOrder): Promise<DispatchedParcel | null>;
}

export interface CorrectedStockPorts extends CountedPorts {
  readonly orders: OrderInSight;
  readonly goods: Pick<GoodsBook, 'movesOf' | 'outOf'>;
  readonly back: Pick<GoodsBackBook, 'ofOrder' | 'ofReturns'>;
  readonly lost: Pick<LostPlaces, 'of'>;
  readonly items: CountedPorts['items'] & { damagedOf(scope: TenantScope, item: ItemRef): Promise<DamagedGoods> };
  readonly journal: {
    leftAsCounted(
      scope: TenantScope,
      order: StockedOrder,
    ): Promise<readonly (CountedStock & { readonly endId: string })[]>;
  };
}

const itemOf = (storeId: string, variantId: string, names: ReadonlyMap<string, string | null>): ItemRef => ({
  ...{ storeId, variantId, name: names.get(variantId) ?? '', sku: '' },
});

export class CorrectedStockService {
  constructor(private readonly ports: CorrectedStockPorts) {}

  leftAsCounted(scope: TenantScope, order: StockedOrder): Promise<readonly (CountedStock & { endId: string })[]> {
    return this.ports.journal.leftAsCounted(scope, order);
  }

  async countedSince(scope: TenantScope, order: StockedOrder): Promise<readonly CountedStock[]> {
    const lost = [...(await this.ports.goods.outOf(scope, order))].filter(([, goods]) => goods.lostEndId !== null);
    if (lost.length === 0) return [];
    const names = await this.ports.orders.namesOf(scope, order);
    const back = await this.ports.back.ofOrder(scope, order);
    const left = await Promise.all(
      lost.map(([variantId, goods]) =>
        this.ofLoss(scope, order, { item: itemOf(order.storeId, variantId, names), goods, back }),
      ),
    );
    return left.flat();
  }

  async undoing(
    scope: TenantScope,
    storeId: string,
    returnIds: readonly string[],
  ): Promise<readonly (UndoneStock & { readonly returnId: string })[]> {
    const rows = await this.ports.back.ofReturns(scope, storeId, returnIds);
    const stock = new Map<string, StockNow | null>();
    const undone: (UndoneStock & { readonly returnId: string })[] = [];
    for (const returnId of returnIds) {
      for (const row of rows.filter((moved) => moved.returnId === returnId)) {
        const names = await this.ports.orders.namesOf(scope, { codOrderId: row.codOrderId, storeId });
        const item = itemOf(storeId, row.variantId, names);
        const before = stock.has(row.variantId) ? stock.get(row.variantId) : await this.stockNow(scope, item);
        const reversal = before === null || before === undefined ? null : movementsOfReversal(row, before);
        if (reversal !== null) stock.set(row.variantId, reversal.stockAfter);
        else if (row.writtenOffQty === 0) continue;
        undone.push({ returnId, ...undoneStockOf(item.name, reversal?.movements ?? [], row.writtenOffQty) });
      }
    }
    return undone;
  }

  private async stockNow(scope: TenantScope, item: ItemRef): Promise<StockNow | null> {
    const counts = await countsNow(this.ports, scope, item);
    return counts === null ? null : { ...(await this.ports.items.damagedOf(scope, item)), counts };
  }

  private async ofLoss(
    scope: TenantScope,
    order: StockedOrder,
    { item, goods, back }: { readonly item: ItemRef; readonly goods: GoodsOut; readonly back: readonly GoodsBack[] },
  ) {
    const { variantId, name } = item;
    const moves = (await this.ports.goods.movesOf(scope, order)).filter((move) => move.variantId === variantId);
    const parcel = await this.ports.orders.parcelOf(scope, order);
    const counts = await countsNow(this.ports, scope, item);
    const ofVariant = back.filter((row) => row.variantId === variantId);
    const lostPlaces = await this.ports.lost.of(scope, order, variantId);
    const found = { moves, back: ofVariant, parcel, lostEndId: null, lostPlaces, counts };
    const { isShelfLeftAlone } = lossOf(goods, found);
    return isShelfLeftAlone ? [{ name, bucket: 'shelf' } as const] : [];
  }
}
