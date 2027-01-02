import type { AdjustPackagingBody, PackagingChange, PackagingDetails } from '@cod/shared';
import { PackagingAdminService } from '../../application/packaging/packaging-admin.service';
import { PackagingListService } from '../../application/packaging/packaging-list.service';
import { PackagingRecorder } from '../../application/packaging/packaging-recorder.service';
import type { Packaging } from '../../domain/packaging/packaging';
import type { JournalledMovement } from '../../domain/ports/movement-recorder.port';
import type { LinkedProduct, PackagingActivity, PackagingAway, Packagings } from '../../domain/ports/packaging.port';
import type { StockRequest } from '../../domain/ports/stock-desk.port';
import { RequestKeys } from './request-keys';
import { CALLER } from './stock-world';

const NOW = new Date('2027-01-01T10:00:00Z');
export const BOX: PackagingDetails = {
  ...{ name: 'Small box', price: 50, lowQuantity: 3, productIds: [], quantity: 10, isAlreadyPaid: false },
};

export class PackagingWorld {
  readonly rows = new Map<string, Packaging>();
  readonly links = new Map<string, readonly string[]>();
  readonly away = new Map<string, PackagingAway>();
  readonly ownProducts = new Map([
    ['7', 'Kaftan'],
    ['8', 'Shirt'],
  ]);
  readonly journal: JournalledMovement[] = [];
  readonly events: JournalledMovement[] = [];
  readonly activities: PackagingActivity[] = [];
  readonly toldLow: string[] = [];
  readonly calls: string[] = [];
  isInTransaction = true;
  private readonly requests = new RequestKeys('1');

  readonly packagings: Packagings = {
    ofStore: () => Promise.resolve([...this.rows.values()]),
    lock: (_store, ids) => {
      this.calls.push(`lock ${ids.join()}`);
      return Promise.resolve([...this.rows.values()].filter(({ id }) => ids.includes(id)));
    },
    insert: (_store, packaging) => {
      this.rows.set(packaging.id, packaging);
      return Promise.resolve();
    },
    change: (_store, id, change) => {
      this.rows.set(id, { ...this.of(id), ...change });
      return Promise.resolve();
    },
  };
  readonly linked = {
    ofStore: () =>
      Promise.resolve(
        new Map([...this.links].map(([id, productIds]) => [id, productIds.map((each) => this.named(each))])),
      ),
    replace: (_store: unknown, id: string, productIds: readonly string[]) => {
      this.links.set(id, productIds);
      return Promise.resolve();
    },
  };
  readonly telemetry = {
    becameLow: (_store: unknown, { id }: Packaging) => {
      this.toldLow.push(id);
      return Promise.resolve();
    },
  };
  readonly recorder = new PackagingRecorder({
    packagings: this.packagings,
    journal: {
      inTransaction: () => this.isInTransaction,
      append: (_scope, movement) => this.kept(this.journal, movement),
    },
    events: { recorded: (_scope, movement) => this.kept(this.events, movement) },
    signals: { recorded: () => Promise.resolve() },
    telemetry: this.telemetry,
    nextId: () => String(900 + this.journal.length),
    now: () => NOW,
  });
  private readonly admin = new PackagingAdminService({
    packagings: this.packagings,
    links: this.linked,
    products: { areOfStore: (_store, ids) => Promise.resolve(ids.every((id) => this.ownProducts.has(id))) },
    locations: {
      lock: () => {
        this.calls.push('lock the store');
        return Promise.resolve([]);
      },
    },
    requests: this.requests,
    recorder: this.recorder,
    activity: {
      recordPackaging: (_caller, activity) => {
        this.activities.push(activity);
        return Promise.resolve();
      },
    },
    telemetry: this.telemetry,
    now: () => NOW,
  });
  private readonly lists = new PackagingListService({
    ...{ packagings: this.packagings, links: this.linked },
    uses: { awayOf: () => Promise.resolve(this.away) },
  });

  added = (change: Partial<PackagingDetails> = {}, request: StockRequest = this.requests.fresh()): Promise<string> =>
    this.admin.create(CALLER, { ...BOX, ...change }, request);
  change = (id: string, change: PackagingChange): Promise<void> => this.admin.change(CALLER, id, change);
  adjust = (
    id: string,
    { isAlreadyPaid = false, ...body }: Omit<AdjustPackagingBody, 'isAlreadyPaid'> & { isAlreadyPaid?: boolean },
    request = this.requests.fresh(),
  ): Promise<void> => this.admin.adjust(CALLER, id, { ...body, isAlreadyPaid }, request);
  listed = (seesPrices = true) => this.lists.ofStore(CALLER, { seesPrices });
  request = (): StockRequest => this.requests.fresh();

  of(id: string): Packaging {
    const packaging = this.rows.get(id);
    if (packaging === undefined) throw new Error(`no packaging ${id}`);
    return packaging;
  }
  countsOf(id: string): readonly [number, number] {
    const { availableQty, damagedQty } = this.of(id);
    return [availableQty, damagedQty];
  }
  told = () => this.journal.map(({ reason, bucket, direction, quantity }) => [reason, bucket, direction, quantity]);

  private named(id: string): LinkedProduct {
    return { id, name: this.ownProducts.get(id) ?? '' };
  }
  private kept(list: JournalledMovement[], movement: JournalledMovement): Promise<void> {
    list.push(movement);
    return Promise.resolve();
  }
}
