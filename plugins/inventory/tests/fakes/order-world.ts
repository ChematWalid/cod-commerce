import { toBusinessId } from '@cod/shared';
import { ShelfPlacer } from '../../application/locations/shelf-placer.service';
import { LossJournal } from '../../application/loss-journal';
import { OrderStockSync } from '../../application/order-stock-sync.service';
import type { DispatchedParcel, GoodsMove, GoodsOut } from '../../domain/goods-out';
import type { MovementDraft } from '../../domain/ports/movement-recorder.port';
import type { LostPlace } from '../../domain/ports/order-stock.port';
import type { GoodsBack } from '../../domain/ports/return-stock.port';
import { wholeCounts } from './bucket-counts';
import { LocationWorld } from './location-world';

const scope = { businessId: toBusinessId('7') };
const AT = new Date('2026-12-28T10:00:00Z');
const EVENT = { codOrderId: '900', storeId: '5' };
export const left = (change: Partial<GoodsMove> = {}): GoodsMove => ({
  movementId: '1',
  variantId: '42',
  fulfilmentId: '31',
  units: 2,
  isCounted: true,
  unitCost: 900,
  fulfilmentState: 'Shipped',
  soldAt: AT,
  shelfCounts: 0,
  isTold: false,
  places: [],
  ...change,
});

export class OrderWorld {
  moves: GoodsMove[] = [];
  parcel: DispatchedParcel | null = { id: '70', dispatchedAt: AT, fulfilmentId: '31' };
  lostEndId: string | null = null;
  counts = wholeCounts();
  back: GoodsBack[] = [];
  isCounted = true;
  name: string | null = 'Kaftan';
  readonly calls: string[] = [];
  readonly followed: unknown[] = [];
  readonly goods = new Map<string, GoodsOut>();
  private readonly told = new Set<string>();
  readonly journal: MovementDraft[] = [];
  readonly locationWorld = new LocationWorld();
  readonly main = this.locationWorld.opened();
  lostPlaces: readonly LostPlace[] = [];
  private readonly movements = {
    record: (_scope: unknown, draft: MovementDraft) => {
      this.journal.push(draft);
      return Promise.resolve();
    },
  };
  private readonly service = new OrderStockSync({
    locks: {
      order: () =>
        this.called('order', {
          ...{ names: new Map([['42', this.name]]), lostEndId: this.lostEndId },
          ...{ place: 'away', hasReachedBuyer: false },
        }),
      dispatchedParcel: () => this.called('parcel', this.parcel),
      stock: (_scope, ids) => this.called(`stock ${ids.join()}`, new Map(ids.map((id) => [id, `SKU-${id}`]))),
    },
    goods: {
      movesOf: () =>
        this.called(
          'moves',
          this.moves.map((move) => this.kept(move)),
        ),
      outOf: () => Promise.resolve(new Map(this.goods)),
      start: (_scope, _order, variantId, goods) => this.save(variantId, goods),
      change: (_scope, _order, variantId, goods) => this.save(variantId, goods),
      markTold: (_scope, movementIds) => {
        for (const movementId of movementIds) this.told.add(movementId);
        return Promise.resolve();
      },
    },
    back: { ofOrder: () => Promise.resolve(this.back) },
    items: { countsOf: () => Promise.resolve(this.counts) },
    shelf: { variantOf: () => Promise.resolve({ productId: '1', isCounted: this.isCounted }) },
    movements: this.movements,
    losses: new LossJournal({
      movements: this.movements,
      placer: new ShelfPlacer({
        locations: this.locationWorld.stored,
        book: this.locationWorld.book,
        origins: { of: () => Promise.resolve(null) },
      }),
      lost: {
        replace: (_scope, _order, _variantId, places) => {
          this.lostPlaces = places;
          return Promise.resolve();
        },
      },
    }),
    lost: { of: () => Promise.resolve(this.lostPlaces) },
    settlement: { settle: (_scope, _order, place) => this.called(`settle ${place}`, undefined) },
    packaging: {
      follow: (_scope, _order, { place, hasReachedBuyer }) => {
        this.followed.push([place, hasReachedBuyer]);
        return Promise.resolve();
      },
    },
  });

  hear = (returned?: readonly string[]) => this.service.sync(scope, EVENT, returned);

  private kept(move: GoodsMove): GoodsMove {
    const movementId = [move.variantId, move.fulfilmentId, move.units < 0 ? 'back' : 'out'].join(' ');
    return { ...move, movementId, isTold: this.told.has(movementId) };
  }

  private called<T>(name: string, answer: T): Promise<T> {
    this.calls.push(name);
    return Promise.resolve(answer);
  }

  private save(variantId: string, goods: GoodsOut): Promise<void> {
    this.goods.set(variantId, goods);
    return Promise.resolve();
  }
}
