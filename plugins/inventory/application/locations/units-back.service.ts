import type { UnitsBackOutcome } from '@cod/plugin-carriers';
import type { CountedSinceView, TenantScope, WasBackAtCount } from '@cod/shared';
import { placesOf } from '../../domain/goods-out';
import { unitsCountedOut, unitsLeftOut } from '../../domain/locations/found-units';
import { negated, unitsIn } from '../../domain/locations/placed-units';
import { lastCountedAt } from '../../domain/locations/shelf-counts';
import type { CountedProducts } from '../../domain/ports/counted-products.port';
import type { MovementDraft, StockItems } from '../../domain/ports/movement-recorder.port';
import type { OrderStockLocks } from '../../domain/ports/order-stock.port';
import type { OutsByParcel, ParcelOrigins, PlacedMove, PlacedMoves } from '../../domain/ports/placed-moves.port';
import type { StoreScope } from '../../domain/ports/stock-desk.port';
import { type CountedPorts, countsNow } from '../counts-now';
import { backIn, type FoundUnitsOfParcel, goodsOf, parcelOutsOf, variantsOf } from './parcel-units';
import type { ShelfPlacer } from './shelf-placer.service';

export interface UnitsBackPorts extends CountedPorts {
  readonly items: Pick<StockItems, 'countsOf' | 'countDatesOf'>;
  readonly placed: Pick<PlacedMoves, 'ofFulfilment'>;
  readonly origins: Pick<ParcelOrigins, 'outsOf' | 'lockedOutsOf'>;
  readonly locks: Pick<OrderStockLocks, 'order' | 'stock'>;
  readonly placer: Pick<ShelfPlacer, 'give'>;
  readonly products: CountedProducts;
  readonly movements: { record(scope: TenantScope, draft: MovementDraft): Promise<void> };
}

export interface BackUnitsOfParcel extends FoundUnitsOfParcel {
  readonly actorId: number | null;
  readonly wereBackAtCount: readonly WasBackAtCount[];
}

interface LeftOutProduct {
  readonly view: CountedSinceView;
  readonly goods: Parameters<typeof unitsLeftOut>[0];
  readonly back: readonly PlacedMove[];
}

const isAbout =
  ({ variantId, countedAt }: CountedSinceView) =>
  (said: WasBackAtCount): boolean =>
    said.variantId === variantId && said.countedAt === countedAt;

export class UnitsBack {
  constructor(private readonly ports: UnitsBackPorts) {}

  async countedSince(scope: TenantScope, parcel: FoundUnitsOfParcel): Promise<readonly CountedSinceView[]> {
    const back = await this.backOf(scope, parcel);
    const left = await this.leftOut(scope, parcel, back, (ids) => this.ports.origins.outsOf(scope, ids));
    return left.map(({ view }) => view);
  }

  async backOnShelf(scope: TenantScope, parcel: BackUnitsOfParcel): Promise<UnitsBackOutcome> {
    const { locks, origins } = this.ports;
    await locks.order(scope, parcel);
    const back = await this.backOf(scope, parcel);
    const skus = await locks.stock(scope, variantsOf(back));
    const left = await this.leftOut(scope, parcel, back, (ids) => origins.lockedOutsOf(scope, ids));
    const answered = left.flatMap((product) => {
      const said = parcel.wereBackAtCount.find(isAbout(product.view));
      return said === undefined ? [] : [{ product, wasBack: said.wasBack }];
    });
    if (answered.length !== left.length || answered.length !== parcel.wereBackAtCount.length) {
      return { kind: 'countedSince', products: left.map(({ view }) => view) };
    }
    for (const { product, wasBack } of answered) {
      if (!wasBack) await this.putBack(scope, parcel, product, skus.get(product.view.variantId) ?? '');
    }
    return {
      kind: 'settled',
      products: answered.map(({ product, wasBack }) => ({ name: product.view.name, wasBack })),
    };
  }

  private async backOf(
    scope: TenantScope,
    { storeId, fulfilmentId }: FoundUnitsOfParcel,
  ): Promise<readonly PlacedMove[]> {
    return backIn(await this.ports.placed.ofFulfilment({ scope, storeId }, fulfilmentId));
  }

  private async leftOut(
    scope: TenantScope,
    parcel: FoundUnitsOfParcel,
    back: readonly PlacedMove[],
    read: (parcelIds: readonly string[]) => Promise<OutsByParcel>,
  ): Promise<readonly LeftOutProduct[]> {
    if (back.length === 0) return [];
    const { placed, products } = this.ports;
    const store: StoreScope = { scope, storeId: parcel.storeId };
    const outs = await parcelOutsOf(placed, store, parcel, read);
    const left: LeftOutProduct[] = [];
    for (const [variantId, name] of await products.namesOfExisting(store, variantsOf(back))) {
      const goods = { ...goodsOf(outs, variantId), originId: parcel.originId };
      const product = await this.leftOutOf(store, goods, name);
      if (product !== null) left.push({ ...product, back: back.filter((move) => move.variantId === variantId) });
    }
    return left;
  }

  private async leftOutOf(
    { scope, storeId }: StoreScope,
    goods: Omit<LeftOutProduct['goods'], 'counts'>,
    name: string,
  ): Promise<Omit<LeftOutProduct, 'back'> | null> {
    const { variantId } = goods;
    const item = { storeId, variantId, name, sku: '' };
    const counts = await countsNow(this.ports, scope, item);
    const dates = await this.ports.items.countDatesOf(scope, item);
    if (counts === null || dates === null) return null;
    const known = { ...goods, counts: counts.lastShelfCounts };
    const places = unitsLeftOut(known);
    if (unitsIn(places) === 0) return null;
    const days = places.map(({ locationId }) => lastCountedAt(known.counts, dates, locationId).getTime());
    return { view: { variantId, name, countedAt: new Date(Math.max(...days)).toISOString() }, goods: known };
  }

  private async putBack(
    scope: TenantScope,
    { storeId, codOrderId, actorId }: BackUnitsOfParcel,
    { view: { variantId, name }, goods, back }: LeftOutProduct,
    sku: string,
  ): Promise<void> {
    const places = await this.ports.placer.give({ scope, storeId }, negated(back.flatMap(placesOf)));
    for (const { locationId, units: quantity } of unitsCountedOut({ ...goods, sales: [{ places }] })) {
      await this.ports.movements.record(scope, {
        ...{ item: { storeId, variantId, name, sku }, unitCost: back[0]?.unitCost ?? null },
        ...{ bucket: 'shelf', direction: 'in', reason: 'return_restocked', quantity },
        ...{ links: { codOrderId, locationId }, actorId },
      });
    }
  }
}
