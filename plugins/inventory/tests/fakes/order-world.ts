import { toBusinessId } from '@cod/shared';
import { OrderStockSync } from '../../application/order-stock-sync.service';
import type { DispatchedParcel, GoodsMove, GoodsOut } from '../../domain/goods-out';
import type { MovementDraft } from '../../domain/ports/movement-recorder.port';
import type { GoodsBack } from '../../domain/ports/return-stock.port';

const scope = { businessId: toBusinessId('7') };
const AT = new Date('2026-12-28T10:00:00Z');
const EVENT = { codOrderId: '900', storeId: '5' };
export const left = (change: Partial<GoodsMove> = {}): GoodsMove => ({
  variantId: '42',
  fulfilmentId: '31',
  units: 2,
  isCounted: true,
  unitCost: 900,
  fulfilmentState: 'Shipped',
  soldAt: AT,
  shelfCounts: 0,
  places: [],
  ...change,
});

export class OrderWorld {
  moves: GoodsMove[] = [];
  parcel: DispatchedParcel | null = { id: '70', dispatchedAt: AT, fulfilmentId: '31' };
  lostEndId: string | null = null;
  shelfCounts = 0;
  back: GoodsBack[] = [];
  isCounted = true;
  name: string | null = 'Kaftan';
  readonly calls: string[] = [];
  readonly goods = new Map<string, GoodsOut>();
  readonly placed = new Map<string, number>();
  readonly journal: MovementDraft[] = [];
  private readonly service = new OrderStockSync({
    locks: {
      order: () =>
        this.called('order', { names: new Map([['42', this.name]]), lostEndId: this.lostEndId, place: 'away' }),
      dispatchedParcel: () => this.called('parcel', this.parcel),
      stock: (_scope, ids) => this.called(`stock ${ids.join()}`, new Map(ids.map((id) => [id, `SKU-${id}`]))),
    },
    goods: {
      movesOf: () => this.called('moves', [...this.moves]),
      outOf: () => Promise.resolve(new Map(this.goods)),
      start: (_scope, _order, variantId, goods) => this.save(variantId, goods),
      change: (_scope, _order, variantId, goods) => this.save(variantId, goods),
    },
    places: {
      ofOrder: () => Promise.resolve(new Map([['42', new Map(this.placed)]])),
      save: (_scope, _order, _variantId, { locationId, units }) =>
        Promise.resolve(void this.placed.set(locationId, units)),
    },
    back: { ofOrder: () => Promise.resolve(this.back) },
    items: { countsOf: () => Promise.resolve({ shelf: this.shelfCounts, damaged: 0 }) },
    shelf: { variantOf: () => Promise.resolve({ productId: '1', isCounted: this.isCounted }) },
    movements: {
      record: (_scope, draft) => {
        this.journal.push(draft);
        return Promise.resolve();
      },
    },
    settlement: { settle: (_scope, _order, place) => this.called(`settle ${place}`, undefined) },
  });

  hear = (returned?: readonly string[]) => this.service.sync(scope, EVENT, returned);

  private called<T>(name: string, answer: T): Promise<T> {
    this.calls.push(name);
    return Promise.resolve(answer);
  }

  private save(variantId: string, goods: GoodsOut): Promise<void> {
    this.goods.set(variantId, goods);
    return Promise.resolve();
  }
}
