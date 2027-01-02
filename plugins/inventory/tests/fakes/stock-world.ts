import { type AddStockRow, type AdjustStockBody, toBusinessId, toSnowflake } from '@cod/shared';
import { AdjustStockService } from '../../application/adjust-stock.service';
import { CountStockService } from '../../application/count-stock.service';
import { DoubtedUnits } from '../../application/doubted-units';
import { LocationBook } from '../../application/locations/location-book.service';
import { MovementRecorder } from '../../application/movement-recorder.service';
import { StockItemViews } from '../../application/stock-item-views';
import { StockItemWriter } from '../../application/stock-item-writer';
import { damagedAfter, totalAfter } from '../../domain/movement';
import type { OpenShipment } from '../../domain/open-shipment';
import type { BucketCounts, RecordedMovement } from '../../domain/ports/movement-recorder.port';
import type {
  StockActivity,
  StockCaller,
  StockDeskPorts,
  StockItem,
  StockRequest,
  StockVariant,
} from '../../domain/ports/stock-desk.port';
import { wholeCounts } from './bucket-counts';
import { countBasisAmong, type RememberedParcel } from './count-books';
import { freshItem } from './fresh-item';
import { LocationRows, MAIN_LOCATION } from './location-rows';
import { shipmentsAmong } from './open-shipments';
import { RequestKeys } from './request-keys';
import { productsAmong } from './stock-products';

interface ShelfRow {
  onHand: number;
  allocated: number;
  isCounted: boolean;
}

export const CALLER: StockCaller = { scope: { businessId: toBusinessId('7') }, storeId: '5', actorId: 1 };

export class StockWorld {
  readonly calls: string[] = [];
  readonly movements: RecordedMovement[] = [];
  readonly counted: string[] = [];
  readonly mended: unknown[] = [];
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
  readonly openShipments: OpenShipment[] = [];
  readonly leftMeanwhile: OpenShipment[] = [];
  private readonly variants = new Map<string, StockVariant>();
  private readonly removed = new Set<string>();
  private readonly packs = new Map<string, readonly string[]>();
  readonly ports: StockDeskPorts = this.portsOfDesk();
  readonly parcels = new Map<string, RememberedParcel>();
  readonly basis = countBasisAmong(
    {
      ...this.ports,
      locations: this.rows.stored,
      items: { countsOf: (_scope, { variantId }) => this.countsOf(variantId) },
    },
    this.parcels,
  );
  protected readonly movementRecorder = this.recorder();
  protected readonly writer = new StockItemWriter(this.ports, this.movementRecorder);
  protected readonly counting = new CountStockService(this.ports, this.writer);
  private readonly adjusting = new AdjustStockService(this.ports, this.writer);
  readonly views = new StockItemViews(this.ports, new DoubtedUnits(this.ports));

  variant(variantId: string, productId = `1${variantId}`, sku = `S${variantId}`): string {
    this.variants.set(variantId, { variantId, productId, isPack: false, name: `V${variantId}`, sku });
    this.shelf.set(variantId, { onHand: 0, allocated: 0, isCounted: false });
    return variantId;
  }

  remove(variantId: string): void {
    this.removed.add(variantId);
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
    return this.counting.addAll(CALLER, { inventories: [...inventories], isAlreadyPaid: false }, request);
  }

  addPaid(...inventories: readonly AddStockRow[]): Promise<void> {
    return this.counting.addAll(CALLER, { inventories: [...inventories], isAlreadyPaid: true }, this.requests.fresh());
  }

  addAt(locationId: string, ...inventories: readonly AddStockRow[]): Promise<void> {
    const batch = { inventories: [...inventories], locationId: toSnowflake(locationId), isAlreadyPaid: false };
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
    body: Omit<AdjustStockBody, 'isAlreadyPaid'> & Partial<Pick<AdjustStockBody, 'isAlreadyPaid'>>,
    request = this.requests.fresh(),
  ): Promise<void> {
    return this.adjusting.adjust(CALLER, itemId, { isAlreadyPaid: false, ...body }, request);
  }

  edit(itemId: string, price: number): Promise<void> {
    return this.counting.edit(CALLER, itemId, { price, quantity: 0 });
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

  private countsOf(variantId: string): Promise<BucketCounts> {
    return Promise.resolve({ ...wholeCounts(), shelf: this.itemOf(variantId).shelfCounts });
  }

  private changeItem(id: string, change: Partial<StockItem>): void {
    const item = this.items.get(id);
    if (item !== undefined) this.items.set(id, { ...item, ...change });
  }

  private portsOfDesk(): StockDeskPorts {
    return {
      products: productsAmong({
        variants: this.variants,
        removed: this.removed,
        packs: this.packs,
        onLock: (productId) => {
          this.calls.push(`product ${productId}`);
          this.onProductLock(productId);
        },
      }),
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
          const item = before ?? freshItem(variantId);
          this.items.set(item.id, item);
          return Promise.resolve(item);
        },
        change: (_caller, id, change) => {
          this.changeItem(id, change);
          return Promise.resolve();
        },
        counted: (_scope, { variantId }, part) => {
          this.counted.push(`${variantId} ${typeof part === 'string' ? part : `at ${part.locationId}`}`);
          const { id, shelfCounts } = this.itemOf(variantId);
          if (part !== 'damaged') this.changeItem(id, { shelfCounts: shelfCounts + 1 });
          return Promise.resolve();
        },
      },
      places: this.book,
      storefront: {
        changed: (_scope, _storeId, productId) => {
          this.changedProducts.push(productId);
          return Promise.resolve();
        },
        stockChanged: () => Promise.resolve(),
      },
      requests: {
        claim: (caller, request) => {
          this.calls.push(`key ${request.key}`);
          return this.requests.claim(caller, request);
        },
      },
      visibleOrders: { among: () => Promise.resolve(this.visibleOrderIds) },
      shipments: shipmentsAmong(this.openShipments, this.leftMeanwhile),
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
      basis: this.basis,
      shelf: this.ports.shelf,
      items: {
        counted: this.ports.items.counted,
        countsOf: (_scope, { variantId }) => Promise.resolve(wholeCounts(this.itemOf(variantId).shelfCounts)),
        has: (_scope, { variantId }) =>
          Promise.resolve([...this.items.values()].some((item) => item.variantId === variantId)),
        mended: (_scope, { variantId }, { locationId, units }) => {
          this.mended.push([variantId, locationId, units]);
          return Promise.resolve();
        },
        changeDamaged: (_scope, { variantId }, change) => {
          const { id, damagedQty } = this.itemOf(variantId);
          this.changeItem(id, { damagedQty: damagedAfter(damagedQty, change) });
          return Promise.resolve();
        },
      },
      journal: {
        inTransaction: () => true,
        append: (_scope, movement) => {
          this.movements.push(movement as RecordedMovement);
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
