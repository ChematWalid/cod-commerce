import { FEATURE_KEYS, requireFeature, type SeenStockKey, seenStockKeyOf } from '@cod/shared';
import type { ShipmentOpenError } from '../../domain/errors';
import type { StockCaller, StockDeskPorts, StockItem } from '../../domain/ports/stock-desk.port';
import { assertMayMake, type SheetChange, type SheetRights, verdictOf } from '../../domain/sheet-verdict';
import type { CountStockService } from '../count-stock.service';
import { openShipmentsOf } from '../open-shipments';
import type { GoodsReceived, StockItemWriter } from '../stock-item-writer';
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
    const locked = await this.lock(caller, [...variants.keys()]);

    const outcomes: SheetOutcome[] = [];
    for (const { row, variant: named } of rows) {
      const variant = variants.get(named.variantId);
      if (variant === undefined) outcomes.push(refusedRow(row, named, 'not-found'));
      else outcomes.push(await this.applyRow(caller, { row, variant }, locked, seen));
    }
    return outcomes;
  }

  private async lock(caller: StockCaller, variantIds: readonly string[]): Promise<LockedStock> {
    const counted = await this.ports.shelf.lock(caller.scope, variantIds);
    const { id: locationId } = await this.ports.places.openAt(caller);
    const standing = await standingOf(this.ports, caller, variantIds, counted);
    const starting = variantIds.filter((variantId) => standing.get(variantId)?.now.isCounted === false);
    if (starting.length > 0) await requireFeature(FEATURE_KEYS.TrackedItems, caller.scope);
    return { locationId, standing, open: await openShipmentsOf(this.ports, caller, starting) };
  }

  private async applyRow(
    caller: StockCaller,
    named: NamedRow,
    { locationId, standing, open }: LockedStock,
    { rights, versions }: SeenStock,
  ): Promise<SheetOutcome> {
    const { row, variant } = named;
    const stock = standing.get(variant.variantId);
    if (stock === undefined) return refusedRow(row, variant, 'not-found');
    const verdict = verdictOf(row, stock.now);
    if (verdict.kind === 'unchanged') return verdict;
    if (versionOf(stock.now, rights.seesPrices) !== versions[seenStockKeyOf(variant)]) {
      return refusedRow(row, variant, 'stock-moved');
    }
    if (verdict.kind === 'refused') {
      return { kind: 'refused', problem: refusedByVerdict(named, verdict) };
    }
    assertMayMake(verdict.change, rights);
    const shipment = open.get(variant.variantId);
    if (shipment !== undefined) return heldUp(named, shipment);
    await this.write(caller, named, stock, { ...verdict.change, locationId });
    return { kind: 'applied' };
  }

  private async write(
    caller: StockCaller,
    { variant }: NamedRow,
    { item, now }: StandingStock,
    { quantity, ...terms }: SheetChange & Pick<GoodsReceived, 'locationId'>,
  ): Promise<void> {
    if (item === undefined || !now.isCounted) {
      await this.counting.start(caller, variant, { ...terms, quantity: quantity ?? 0, reason: COUNTED });
      return;
    }
    const counted: { readonly item: StockItem; readonly variant: NamedRow['variant'] } = { item, variant };
    const count = { quantity: (quantity ?? 0) - now.onHand, reason: COUNTED, countsEveryLocation: true } as const;
    await this.writer.write(caller, counted, { ...terms, ...(quantity === undefined ? { quantity: 0 } : count) });
  }
}
