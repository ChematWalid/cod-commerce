import { FEATURE_KEYS, requireFeature, type SeenStockKey, seenStockKeyOf } from '@cod/shared';
import type { ShipmentOpenError } from '../../domain/errors';
import type { StockCaller, StockDeskPorts, StockItem } from '../../domain/ports/stock-desk.port';
import { assertMayMake, type SheetChange, type SheetRights, verdictOf } from '../../domain/sheet-verdict';
import type { CountStockService } from '../count-stock.service';
import { openShipmentsOf } from '../open-shipments';
import type { GoodsReceived, StockItemWriter } from '../stock-item-writer';
import { changesNothing, termsTakenWith, type VariantTerms, withoutTaken } from './sheet-figures';
import { heldUp, type NamedRow, refusedByVerdict, refusedRow, type SheetOutcome } from './sheet-outcome';
import { type StandingStock, standingOf, versionOf } from './stock-now';

export interface SeenStock {
  readonly rights: SheetRights;
  readonly versions: Readonly<Record<SeenStockKey, string>>;
}

interface LockedStock {
  readonly locationId: string;
  readonly standing: ReadonlyMap<string, StandingStock>;
  readonly open: ReadonlyMap<string, ShipmentOpenError>;
}

interface Written {
  readonly started: Set<string>;
  readonly taken: Map<string, VariantTerms>;
}

const COUNTED = 'stock_count';

export class ApplySheetService {
  constructor(
    private readonly ports: StockDeskPorts,
    private readonly counting: CountStockService,
    private readonly writer: StockItemWriter,
  ) {}

  async apply(caller: StockCaller, rows: readonly NamedRow[], seen: SeenStock): Promise<readonly SheetOutcome[]> {
    const ids = rows.map(({ variant }) => variant.variantId);
    const known = new Map(rows.map(({ variant }) => [variant.variantId, variant]));
    await this.counting.lockProducts(caller, known);
    const variants = await this.ports.products.variantsOf(caller, ids);
    const locked = await this.lock(
      caller,
      rows.filter(({ variant }) => variants.has(variant.variantId)),
    );
    const written: Written = { started: new Set(), taken: new Map() };

    const outcomes: SheetOutcome[] = [];
    for (const { row, variant: named, location } of rows) {
      const variant = variants.get(named.variantId);
      if (variant === undefined) outcomes.push(refusedRow(row, named, 'not-found'));
      else outcomes.push(await this.applyRow(caller, { row, variant, location }, { ...locked, written }, seen));
    }
    return outcomes;
  }

  private async lock(caller: StockCaller, rows: readonly NamedRow[]): Promise<LockedStock> {
    const variantIds = rows.map(({ variant }) => variant.variantId);
    const counted = await this.ports.shelf.lock(caller.scope, variantIds);
    const { id: locationId } = await this.ports.places.openAt(caller);
    const standing = await standingOf(this.ports, caller, rows, counted);
    const starting = variantIds.filter((variantId) => !counted.has(variantId));
    if (starting.length > 0) await requireFeature(FEATURE_KEYS.TrackedItems, caller.scope);
    return { locationId, standing, open: await openShipmentsOf(this.ports, caller, starting) };
  }

  private async applyRow(
    caller: StockCaller,
    named: NamedRow,
    { locationId, standing, open, written }: LockedStock & { readonly written: Written },
    { rights, versions }: SeenStock,
  ): Promise<SheetOutcome> {
    const { row, variant, location } = named;
    const key = seenStockKeyOf({ variantId: variant.variantId, locationId: location?.id });
    const stock = standing.get(key);
    if (stock === undefined) return refusedRow(row, variant, 'not-found');
    const verdict = verdictOf(row, stock.now);
    if (verdict.kind === 'unchanged') return verdict;
    if (versionOf(stock.now, rights.seesPrices) !== versions[key]) {
      return refusedRow(row, variant, 'stock-moved');
    }
    if (verdict.kind === 'refused') {
      return { kind: 'refused', problem: refusedByVerdict(named, verdict) };
    }
    assertMayMake(verdict.change, rights);
    const shipment = open.get(variant.variantId);
    if (shipment !== undefined) return heldUp(named, shipment);
    const taken = written.taken.get(variant.variantId);
    const change = withoutTaken(verdict.change, taken);
    if (!changesNothing(change)) {
      const goods = { ...change, locationId: location?.id ?? locationId };
      await this.write(caller, named, await this.standingNow(caller, named, stock, written), goods);
      written.taken.set(variant.variantId, termsTakenWith(taken, change));
    }
    return { kind: 'applied' };
  }

  private async standingNow(
    caller: StockCaller,
    { variant: { variantId } }: NamedRow,
    stock: StandingStock,
    { started }: Written,
  ): Promise<StandingStock> {
    if (!started.has(variantId)) {
      if (!stock.now.isCounted) started.add(variantId);
      return stock;
    }
    const [item] = await this.ports.items.ofVariants(caller, [variantId]);
    return { item, now: { ...stock.now, isCounted: true, onHand: 0 } };
  }

  private async write(
    caller: StockCaller,
    { variant, location }: NamedRow,
    { item, now }: StandingStock,
    { quantity, ...terms }: SheetChange & Pick<GoodsReceived, 'locationId'>,
  ): Promise<void> {
    if (item === undefined || !now.isCounted) {
      await this.counting.start(caller, variant, { ...terms, quantity: quantity ?? 0, reason: COUNTED });
      return;
    }
    const counted: { readonly item: StockItem; readonly variant: NamedRow['variant'] } = { item, variant };
    const count = {
      quantity: (quantity ?? 0) - now.onHand,
      reason: COUNTED,
      countsEveryLocation: location === undefined,
    } as const;
    await this.writer.write(caller, counted, { ...terms, ...(quantity === undefined ? { quantity: 0 } : count) });
  }
}
