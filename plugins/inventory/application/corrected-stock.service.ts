import type { TenantScope } from '@cod/shared';
import type { DispatchedParcel, GoodsOut } from '../domain/goods-out';
import { lossOf } from '../domain/lost-goods';
import { isLeftAlone, type StockBucket } from '../domain/movement-types';
import type { CountedBucket, ItemRef } from '../domain/ports/movement-recorder.port';
import type { GoodsBook, StockedOrder } from '../domain/ports/order-stock.port';
import type { GoodsBack, GoodsBackBook } from '../domain/ports/return-stock.port';
import { movementsOfReversal } from '../domain/return-reversal';
import { type CountedPorts, countsNow } from './counts-now';

export interface CountedStock {
  readonly name: string;
  readonly bucket: CountedBucket;
}

/** An order and its parcel, read without a lock. */
export interface OrderInSight {
  namesOf(scope: TenantScope, order: StockedOrder): Promise<ReadonlyMap<string, string | null>>;
  parcelOf(scope: TenantScope, order: StockedOrder): Promise<DispatchedParcel | null>;
}

export interface CorrectedStockPorts extends CountedPorts {
  readonly orders: OrderInSight;
  readonly goods: Pick<GoodsBook, 'movesOf' | 'outOf'>;
  readonly back: Pick<GoodsBackBook, 'ofOrder'>;
  readonly items: CountedPorts['items'] & { damagedOf(scope: TenantScope, item: ItemRef): Promise<number> };
  readonly journal: {
    leftAsCounted(
      scope: TenantScope,
      order: StockedOrder,
    ): Promise<readonly (CountedStock & { readonly endId: string })[]>;
  };
}

const isCounted = (bucket: StockBucket): bucket is CountedBucket => bucket !== 'carrier';

/** What correcting a parcel's end leaves as it was counted (D6154): before anybody confirms, and afterwards. */
export class CorrectedStockService {
  constructor(private readonly ports: CorrectedStockPorts) {}

  leftAsCounted(scope: TenantScope, order: StockedOrder): Promise<readonly (CountedStock & { endId: string })[]> {
    return this.ports.journal.leftAsCounted(scope, order);
  }

  async countedSince(
    scope: TenantScope,
    order: StockedOrder,
  ): Promise<readonly (CountedStock & { readonly returnId: string | null })[]> {
    const names = await this.ports.orders.namesOf(scope, order);
    const itemOf = (variantId: string): ItemRef => ({
      ...{ storeId: order.storeId, variantId, name: names.get(variantId) ?? '', sku: '' },
    });
    const back = await this.ports.back.ofOrder(scope, order);
    const ofReturns = await Promise.all(back.map((row) => this.ofReturn(scope, itemOf(row.variantId), row)));
    const lost = [...(await this.ports.goods.outOf(scope, order))].filter(([, goods]) => goods.lostEndId !== null);
    const ofLoss = await Promise.all(
      lost.map(([variantId, goods]) => this.ofLoss(scope, order, { item: itemOf(variantId), goods, back })),
    );
    return [...ofReturns, ...ofLoss].flat();
  }

  private async ofReturn(scope: TenantScope, item: ItemRef, row: GoodsBack) {
    const counts = await countsNow(this.ports, scope, item);
    if (counts === null) return [];
    const damagedQty = await this.ports.items.damagedOf(scope, item);
    return movementsOfReversal(row, { damagedQty, counts })
      .filter(isLeftAlone)
      .flatMap(({ bucket }) => (isCounted(bucket) ? [{ returnId: row.returnId, name: item.name, bucket }] : []));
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
    const { isShelfLeftAlone } = lossOf(goods, { moves, back: ofVariant, parcel, lostEndId: null, counts });
    return isShelfLeftAlone ? [{ returnId: null, name, bucket: 'shelf' } as const] : [];
  }
}
