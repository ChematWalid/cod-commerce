import type { GoodsPlace, SettleMissingBody } from '@cod/shared';
import { ShelfPlacer } from '../../application/locations/shelf-placer.service';
import { SettleMissingService } from '../../application/settle-missing.service';
import type { MissingGoods, MissingSettlement } from '../../domain/ports/missing-units.port';
import type { MovementDraft } from '../../domain/ports/movement-recorder.port';
import type { StockActivity, StockRequest } from '../../domain/ports/stock-desk.port';
import { wholeCounts } from './bucket-counts';
import { LocationWorld } from './location-world';
import { RequestKeys } from './request-keys';
import { AT, OUT } from './return-world';
import { CALLER } from './stock-world';

export class MissingWorld {
  readonly calls: string[] = [];
  readonly followed: unknown[] = [];
  goods: MissingGoods | null = {
    ...{ id: '300', storeId: '5', returnId: '80', codOrderId: '900', variantId: '42', parcelId: '71' },
    ...{ restockedQty: 1, damagedQty: 0, missingQty: 2, writtenOffQty: 0, journalledLost: 0 },
  };
  place: GoodsPlace = 'back';
  isCounted = true;
  onLock: () => void = () => undefined;
  readonly settlements: MissingSettlement[] = [];
  readonly journal: MovementDraft[] = [];
  readonly events: unknown[] = [];
  readonly activities: StockActivity[] = [];
  readonly origins = new Map<string, string>();
  readonly locationWorld = new LocationWorld();
  readonly main = this.locationWorld.opened();
  private readonly requests = new RequestKeys('6');
  private readonly service = new SettleMissingService({
    requests: this.requests,
    missing: {
      find: (_store, id) => Promise.resolve(this.goods?.id === id ? this.goods : null),
      settle: (_store, goods, settlement) => {
        this.goods = goods;
        this.settlements.push(settlement);
        return Promise.resolve();
      },
    },
    locks: {
      order: () =>
        this.called('order', {
          ...{ names: new Map([['42', 'Kaftan']]), lostEndId: null, place: this.place, hasReachedBuyer: false },
        }),
      dispatchedParcel: () => this.called('parcel', null),
      stock: (_scope, ids) => {
        this.onLock();
        return this.called(`stock ${ids.join()}`, new Map(ids.map((id) => [id, `SKU-${id}`])));
      },
    },
    goods: { outOf: () => Promise.resolve(new Map([['42', OUT]])) },
    items: { countsOf: () => Promise.resolve(wholeCounts(3, 1)) },
    shelf: { variantOf: () => Promise.resolve({ productId: '1', isCounted: this.isCounted }) },
    places: this.locationWorld.book,
    placer: new ShelfPlacer({
      locations: this.locationWorld.stored,
      book: this.locationWorld.book,
      origins: { of: (_scope, parcelId) => Promise.resolve(this.origins.get(parcelId) ?? null) },
    }),
    movements: { record: (_scope, draft) => Promise.resolve(void this.journal.push(draft)) },
    events: { settled: (_scope, _goods, { id }) => Promise.resolve(void this.events.push(id)) },
    activity: { record: (_caller, activity) => Promise.resolve(void this.activities.push(activity)) },
    settlement: { settle: (_scope, _order, place) => this.called(`settle ${place}`, undefined) },
    packaging: {
      follow: (_scope, _order, { place, hasReachedBuyer }) => {
        this.followed.push([place, hasReachedBuyer]);
        return Promise.resolve();
      },
    },
    now: () => AT,
  });

  request(): StockRequest {
    return this.requests.fresh();
  }

  settle(change: Partial<SettleMissingBody> = {}, request = this.request()): Promise<MissingGoods> {
    const body = { from: 'missing', outcome: 'restock', quantity: 1, seen: 2, ...change } as const;
    return this.service.settle(CALLER, '300', body, request);
  }

  private called<T>(name: string, answer: T): Promise<T> {
    this.calls.push(name);
    return Promise.resolve(answer);
  }
}
