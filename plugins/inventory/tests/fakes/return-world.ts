import { type ReturnLine, toBusinessId } from '@cod/shared';
import { ShelfPlacer } from '../../application/locations/shelf-placer.service';
import { ApplyReturnService } from '../../application/apply-return.service';
import type { GoodsMove, GoodsOut } from '../../domain/goods-out';
import type { MovementDraft } from '../../domain/ports/movement-recorder.port';
import type { GoodsBack } from '../../domain/ports/return-stock.port';
import { wholeCounts } from './bucket-counts';
import { LocationWorld } from './location-world';

const scope = { businessId: toBusinessId('7') };
export const AT = new Date('2026-12-28T10:00:00Z');
export const OUT: GoodsOut = {
  outQty: 4,
  isCounted: true,
  unitCost: 900,
  parcelId: '70',
  dispatchedAt: AT,
  journalledLost: 0,
  journalledLostFromShelf: 0,
  lostEndId: null,
};
export const lineOf = (change: Partial<ReturnLine> = {}): ReturnLine => ({
  productId: '1',
  variantId: '42',
  restockQty: 2,
  damagedQty: 1,
  missingQty: 1,
  ...change,
});
export const back = (returnId: string, change: Partial<GoodsBack> = {}): GoodsBack => ({
  returnId,
  variantId: '42',
  restockedQty: 2,
  damagedQty: 1,
  missingQty: 1,
  writtenOffQty: 0,
  missingSince: AT,
  shelfMoved: 2,
  shelfPlaces: [{ locationId: '5', units: 2 }],
  damagedMoved: 1,
  shelfCounts: 3,
  damagedCounts: 1,
  settled: [],
  ...change,
});

export class ReturnWorld {
  readonly calls: string[] = [];
  readonly followed: unknown[] = [];
  readonly out = new Map<string, GoodsOut>([['42', OUT]]);
  readonly back: GoodsBack[] = [];
  readonly journal: MovementDraft[] = [];
  readonly items = new Set(['42']);
  readonly counted = new Set(['42']);
  moves: GoodsMove[] = [];
  counts = wholeCounts(3, 1);
  heardBySync: ReadonlyMap<string, GoodsOut> = new Map();
  readonly origins = new Map<string, string>();
  readonly locationWorld = new LocationWorld();
  readonly main = this.locationWorld.opened();
  private readonly service = new ApplyReturnService({
    placer: new ShelfPlacer({
      locations: this.locationWorld.stored,
      book: this.locationWorld.book,
      origins: { of: (_scope, parcelId) => Promise.resolve(this.origins.get(parcelId) ?? null) },
    }),
    orders: {
      sync: (_scope, _order, returned) => {
        this.heardBySync.forEach((goods, variantId) => this.out.set(variantId, goods));
        return this.called(`sync with ${returned.join()}`, undefined);
      },
    },
    locks: {
      order: () =>
        this.called('order', {
          ...{ names: new Map([['42', 'Kaftan']]), lostEndId: null, place: 'back', hasReachedBuyer: false },
        }),
      dispatchedParcel: () => this.called('parcel', { id: '70', dispatchedAt: AT, fulfilmentId: '31' }),
      stock: (_scope, ids) => this.called(`stock ${ids.join()}`, new Map(ids.map((id) => [id, `SKU-${id}`]))),
    },
    goods: {
      movesOf: () => Promise.resolve(this.moves),
      outOf: () => Promise.resolve(new Map(this.out)),
      start: (_scope, _order, variantId, goods) => {
        this.out.set(variantId, goods);
        return Promise.resolve();
      },
    },
    back: {
      ofOrder: () => Promise.resolve([...this.back]),
      add: (_scope, _order, goods) => {
        this.back.push({ ...goods, settled: [] });
        return Promise.resolve();
      },
    },
    items: {
      countsOf: (_scope, { variantId }) => Promise.resolve(this.items.has(variantId) ? this.counts : null),
    },
    shelf: {
      variantOf: (_scope, variantId) => Promise.resolve({ productId: '1', isCounted: this.counted.has(variantId) }),
    },
    movements: {
      record: (_scope, draft) => {
        this.journal.push(draft);
        return Promise.resolve();
      },
    },
    settlement: { settle: (_scope, _order, place) => this.called(`settle ${place}`, undefined) },
    packaging: {
      follow: (_scope, _order, { place, hasReachedBuyer }) => {
        this.followed.push([place, hasReachedBuyer]);
        return Promise.resolve();
      },
    },
  });

  arrived = (returnId: string, ...lines: ReturnLine[]) => this.arrivedAt(null, returnId, ...lines);

  arrivedAt = (locationId: string | null, returnId: string, ...lines: ReturnLine[]) =>
    this.service.apply(scope, { codOrderId: '900', storeId: '5', returnId, parcelId: '71', at: AT, lines, locationId });

  broughtBack = (returnId: string, ...lines: ReturnLine[]) =>
    this.service.apply(scope, { codOrderId: '900', storeId: '5', returnId, parcelId: null, at: AT, lines });

  placed = () => this.journal.map(({ bucket, quantity, links }) => [bucket, quantity, links.locationId]);

  told = () => this.journal.map(({ reason, direction, quantity }) => [reason, direction, quantity]);

  private called<T>(name: string, answer: T): Promise<T> {
    this.calls.push(name);
    return Promise.resolve(answer);
  }
}
