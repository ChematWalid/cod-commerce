import { type AddStockRow, toBusinessId, toSnowflake } from '@cod/shared';
import { AdjustStockService } from '../../application/adjust-stock.service';
import { CountStockService } from '../../application/count-stock.service';
import { LocationBook } from '../../application/locations/location-book.service';
import { MovementRecorder } from '../../application/movement-recorder.service';
import { StockItemViews } from '../../application/stock-item-views';
import { StockItemWriter } from '../../application/stock-item-writer';
import { damagedAfter, totalAfter } from '../../domain/movement';
import type { OpenShipment } from '../../domain/open-shipment';
import type { RecordedMovement } from '../../domain/ports/movement-recorder.port';
import type {
  ClaimedKey,
  SkuHolder,
  StockActivity,
  StockCaller,
  StockDeskPorts,
  StockItem,
  StockRequest,
  StockRequests,
  StockVariant,
} from '../../domain/ports/stock-desk.port';
import { LocationRows, MAIN_LOCATION } from './location-rows';

interface ShelfRow {
  onHand: number;
  allocated: number;
  isCounted: boolean;
}

export const CALLER: StockCaller = { scope: { businessId: toBusinessId('7') }, storeId: '5', actorId: 1 };

export class RequestKeys implements StockRequests {
  private readonly claims = new Map<string, { readonly id: string; readonly sent: string }>();

  constructor(private readonly idPrefix: string) {}

  fresh(): StockRequest {
    return { key: `key ${String(this.claims.size)}`, target: 'batch', body: {} };
  }

  claim(_caller: StockCaller, { key, target, body }: StockRequest): Promise<ClaimedKey> {
    const [earlier, sent] = [this.claims.get(key), JSON.stringify([target, body])];
    if (earlier !== undefined) {
      return Promise.resolve({ id: earlier.id, claim: earlier.sent === sent ? 'repeated' : 'reused' });
    }
    const id = `${this.idPrefix}${String(this.claims.size + 1)}`;
    this.claims.set(key, { id, sent });
    return Promise.resolve({ id, claim: 'first' });
  }
}

export class StockWorld {
  readonly calls: string[] = [];
  readonly movements: RecordedMovement[] = [];
  readonly counted: string[] = [];
  readonly activities: StockActivity[] = [];
  readonly changedProducts: string[] = [];
  readonly shelf = new Map<string, ShelfRow>();
  readonly items = new Map<string, StockItem>();
  readonly rows = new LocationRows();
  private readonly book = this.bookOf();
  readonly heldByOrders = new Map<string, number>();
  private readonly requests = new RequestKeys('');
  readonly visibleOrderIds = new Set<string>();
  onProductLock: (productId: string) => void = () => undefined;
  readonly openShipments = new Map<string, OpenShipment>();
  private readonly variants = new Map<string, StockVariant>();
  private readonly packs = new Map<string, readonly string[]>();
  protected readonly ports: StockDeskPorts = this.portsOfDesk();
  protected readonly writer = new StockItemWriter(this.ports, this.recorder());
  protected readonly counting = new CountStockService(this.ports, this.writer);
  private readonly adjusting = new AdjustStockService(this.ports, this.writer);
  readonly views = new StockItemViews(this.ports);

  variant(variantId: string, productId = `1${variantId}`, sku = `S${variantId}`): string {
    this.variants.set(variantId, { variantId, productId, isPack: false, name: `V${variantId}`, sku });
    this.shelf.set(variantId, { onHand: 0, allocated: 0, isCounted: false });
    return variantId;
  }

  remove(variantId: string): void {
    this.variants.delete(variantId);
  }

  pack(variantId: string, productIds: readonly string[]): string {
    const productId = `1${this.variant(variantId)}`;
    this.variants.set(variantId, { variantId, productId, isPack: true, name: 'Pack', sku: '' });
    this.packs.set(productId, productIds);
    return variantId;
  }

  add(...rows: readonly AddStockRow[]): Promise<void> {
    return this.addOnce(this.requests.fresh(), ...rows);
  }

  addOnce(request: StockRequest, ...inventories: readonly AddStockRow[]): Promise<void> {
    return this.counting.addAll(CALLER, { inventories: [...inventories] }, request);
  }

  addAt(locationId: string, ...inventories: readonly AddStockRow[]): Promise<void> {
    const batch = { inventories: [...inventories], locationId: toSnowflake(locationId) };
    return this.counting.addAll(CALLER, batch, this.requests.fresh());
  }

  depot(id = '8', change: Partial<typeof MAIN_LOCATION> = {}): string {
    this.rows.locations.set(id, { ...MAIN_LOCATION, id, name: 'Depot', holdsRest: false, isDefault: false, ...change });
    return id;
  }

  async placesOf(variantId: string): Promise<Record<string, number>> {
    return Object.fromEntries((await this.book.atPlace(CALLER, [variantId])).get(variantId) ?? []);
  }

  addTo(
    itemId: string,
    goods: Parameters<CountStockService['addTo']>[2],
    request = this.requests.fresh(),
  ): Promise<void> {
    return this.counting.addTo(CALLER, itemId, goods, request);
  }

  adjust(
    itemId: string,
    body: Parameters<AdjustStockService['adjust']>[2],
    request = this.requests.fresh(),
  ): Promise<void> {
    return this.adjusting.adjust(CALLER, itemId, body, request);
  }

  stop(itemId: string): Promise<void> {
    return this.adjusting.stopCounting(CALLER, itemId);
  }

  itemOf(variantId: string): StockItem {
    const item = [...this.items.values()].find((each) => each.variantId === variantId);
    if (item === undefined) throw new Error(`variant ${variantId} has no item`);
    return item;
  }

  told() {
    return this.movements.map(({ reason, bucket, direction, quantity }) => [reason, bucket, direction, quantity]);
  }

  toldPlaces() {
    return this.movements.map(({ bucket, direction, quantity, links }) => [
      bucket,
      direction,
      quantity,
      links.locationId,
    ]);
  }

  private bookOf(): LocationBook {
    this.rows.locations.set(MAIN_LOCATION.id, MAIN_LOCATION);
    const levels = { levelsOf: (_scope: unknown, ids: readonly string[]) => this.levelsOf(ids) };
    return new LocationBook({ locations: this.rows.stored, elsewhere: this.rows.elsewhere, levels });
  }

  private levelsOf(ids: readonly string[]): Promise<ReadonlyMap<string, ShelfRow>> {
    return Promise.resolve(new Map(ids.map((id) => [id, this.rowOf(id)])));
  }

  private rowOf(variantId: string): ShelfRow {
    const row = this.shelf.get(variantId);
    if (row === undefined) throw new Error(`variant ${variantId} has no shelf`);
    return row;
  }

  private changeItem(id: string, change: Partial<StockItem>): void {
    const item = this.items.get(id);
    if (item !== undefined) this.items.set(id, { ...item, ...change });
  }

  private portsOfDesk(): StockDeskPorts {
    return {
      products: {
        variantsOf: (_caller, ids) =>
          Promise.resolve(new Map([...this.variants].filter(([variantId]) => ids.includes(variantId)))),
        ofSkus: (_caller, skus) =>
          Promise.resolve(
            new Map<string, SkuHolder>(
              skus.map((sku): [string, SkuHolder] => {
                const [first, ...others] = [...this.variants.values()].filter((variant) => variant.sku === sku);
                if (first === undefined) return [sku, { kind: 'none' }];
                return [sku, others.length > 0 ? { kind: 'several' } : { kind: 'one', variantId: first.variantId }];
              }),
            ),
          ),
        productsInPack: (_caller, packId) =>
          Promise.resolve((this.packs.get(packId) ?? []).map((productId) => ({ productId, name: `P${productId}` }))),
        lockIfThere: (_caller, productId) => {
          this.calls.push(`product ${productId}`);
          this.onProductLock(productId);
          return Promise.resolve();
        },
      },
      shelf: {
        lock: (_scope, ids) => {
          this.calls.push(`stock ${ids.join(',')}`);
          return Promise.resolve(new Set(ids.filter((id) => this.rowOf(id).isCounted)));
        },
        countedAmong: (_scope, ids) => Promise.resolve(new Set(ids.filter((id) => this.rowOf(id).isCounted))),
        startCounting: (_scope, id) => {
          this.shelf.set(id, { onHand: 0, allocated: this.heldByOrders.get(id) ?? 0, isCounted: true });
          return Promise.resolve();
        },
        stopCounting: (_scope, id) => {
          this.rowOf(id).isCounted = false;
          return Promise.resolve();
        },
        levelsOf: (_scope, ids) => this.levelsOf(ids),
        variantOf: (_scope, id) => Promise.resolve({ productId: `1${id}`, isCounted: this.rowOf(id).isCounted }),
        change: (_scope, id, change) => {
          const row = this.rowOf(id);
          const before = row.onHand - row.allocated;
          row.onHand = totalAfter(row.onHand, change);
          return Promise.resolve({ before, after: before + change });
        },
      },
      items: {
        findById: (_caller, id) => Promise.resolve(this.items.get(id) ?? null),
        ofVariants: (_caller, ids) =>
          Promise.resolve([...this.items.values()].filter(({ variantId }) => ids.includes(variantId))),
        startCounting: (_caller, { variantId }) => {
          const before = [...this.items.values()].find((item) => item.variantId === variantId);
          const fresh = {
            id: `9${variantId}`,
            variantId,
            damagedQty: 0,
            shelfCounts: 0,
            lowQuantity: null,
            unitCost: null,
          };
          const item = before ?? fresh;
          this.items.set(item.id, item);
          return Promise.resolve(item);
        },
        change: (_caller, id, change) => {
          this.changeItem(id, change);
          return Promise.resolve();
        },
        counted: (_scope, { variantId }, bucket) => {
          this.counted.push(`${variantId} ${bucket}`);
          const { id, shelfCounts } = this.itemOf(variantId);
          if (bucket === 'shelf') this.changeItem(id, { shelfCounts: shelfCounts + 1 });
          return Promise.resolve();
        },
      },
      places: this.book,
      storefront: {
        changed: (_scope, _storeId, productId) => {
          this.changedProducts.push(productId);
          return Promise.resolve();
        },
      },
      requests: {
        claim: (caller, request) => {
          this.calls.push(`key ${request.key}`);
          return this.requests.claim(caller, request);
        },
      },
      visibleOrders: { among: () => Promise.resolve(this.visibleOrderIds) },
      shipments: {
        ofVariants: (_caller, ids) => Promise.resolve(ids.flatMap((id) => this.openShipments.get(id) ?? [])),
      },
      activity: {
        record: (_caller, activity) => {
          this.activities.push(activity);
          return Promise.resolve();
        },
      },
    };
  }

  private recorder(): MovementRecorder {
    const silent = { recorded: () => Promise.resolve() };
    return new MovementRecorder({
      shelf: this.ports.shelf,
      items: {
        counted: this.ports.items.counted,
        has: (_scope, { variantId }) =>
          Promise.resolve([...this.items.values()].some((item) => item.variantId === variantId)),
        mended: () => Promise.resolve(),
        changeDamaged: (_scope, { variantId }, change) => {
          const { id, damagedQty } = this.itemOf(variantId);
          this.changeItem(id, { damagedQty: damagedAfter(damagedQty, change) });
          return Promise.resolve();
        },
      },
      journal: {
        inTransaction: () => true,
        append: (_scope, movement) => {
          this.movements.push(movement);
          return Promise.resolve();
        },
      },
      events: silent,
      storefront: this.ports.storefront,
      places: this.book,
      signals: silent,
      nextId: () => String(this.movements.length + 1),
      now: () => new Date(0),
    });
  }
}
