import {
  FEATURE_KEYS,
  requireFeature,
  type StockFigures,
  type StockSheetChange,
  type StockSheetProblem,
} from '@cod/shared';
import type { StockCaller, StockDeskPorts } from '../../domain/ports/stock-desk.port';
import type { SheetRow } from '../../domain/sheet-rows';
import {
  assertMayMake,
  type SheetChange,
  type SheetRights,
  type StockNow,
  verdictOf,
} from '../../domain/sheet-verdict';
import { openShipmentsOf } from '../open-shipments';
import { heldUp, type NamedRow, namedRowOf, refusedByVerdict } from './sheet-outcome';
import { resolvedRowsOf } from './sheet-variants';
import { standingOf, versionOf } from './stock-now';

export interface ReviewedChange extends NamedRow {
  readonly isStart: boolean;
  readonly view: StockSheetChange;
}

export interface SheetReview {
  readonly changes: readonly ReviewedChange[];
  readonly problems: readonly StockSheetProblem[];
  readonly unchangedRows: readonly number[];
  readonly keptLowQuantityCount: number;
}

export class ReviewSheetService {
  constructor(private readonly ports: StockDeskPorts) {}

  async review(caller: StockCaller, rows: readonly SheetRow[], rights: SheetRights): Promise<SheetReview> {
    const compared = await this.compare(caller, rows, rights);
    const heldUpRows = await this.heldUpAmong(caller, compared.changes);
    return {
      ...compared,
      changes: compared.changes.filter(({ view }) => !heldUpRows.has(view.variantId)),
      problems: [...compared.problems, ...heldUpRows.values()].sort((one, other) => one.row - other.row),
    };
  }

  async compare(caller: StockCaller, rows: readonly SheetRow[], rights: SheetRights): Promise<SheetReview> {
    const { products, shelf } = this.ports;
    const { named, refused } = await resolvedRowsOf(products, caller, rows);
    const ids = named.map(({ variant }) => variant.variantId);
    const standing = await standingOf(this.ports, caller, ids, await shelf.countedAmong(caller.scope, ids));

    const changes: ReviewedChange[] = [];
    const problems = refused.map(({ problem }) => problem);
    const unchangedRows: number[] = [];
    let keptLowQuantityCount = 0;
    for (const each of named) {
      const now = standing.get(each.variant.variantId)?.now;
      if (now === undefined) continue;
      if (each.row.lowQuantity === 'blank' && now.lowQuantity !== null) keptLowQuantityCount += 1;
      const verdict = verdictOf(each.row, now);
      if (verdict.kind === 'unchanged') unchangedRows.push(each.row.row);
      if (verdict.kind === 'refused') problems.push(refusedByVerdict(each, verdict));
      if (verdict.kind !== 'changed') continue;
      assertMayMake(verdict.change, rights);
      changes.push({ ...each, isStart: !now.isCounted, view: changeViewOf(each, now, verdict.change, rights) });
    }
    return { changes, problems, unchangedRows, keptLowQuantityCount };
  }

  private async heldUpAmong(
    caller: StockCaller,
    changes: readonly ReviewedChange[],
  ): Promise<ReadonlyMap<string, StockSheetProblem>> {
    const starting = changes.filter(({ isStart }) => isStart);
    if (starting.length === 0) return new Map();
    await requireFeature(FEATURE_KEYS.TrackedItems, caller.scope);
    const open = await openShipmentsOf(
      this.ports,
      caller,
      starting.map(({ view }) => view.variantId),
    );
    return new Map(
      starting.flatMap((each) => {
        const error = open.get(each.view.variantId);
        return error === undefined ? [] : [[each.view.variantId, heldUp(each, error).problem] as const];
      }),
    );
  }
}

function changeViewOf(
  { row, variant }: NamedRow,
  now: StockNow,
  change: SheetChange,
  { seesPrices }: SheetRights,
): StockSheetChange {
  const quantity = now.isCounted ? now.onHand : null;
  const figures = { quantity, lowQuantity: now.lowQuantity, price: now.unitCost };
  const shown = ({ price, ...rest }: Required<StockFigures>): StockFigures => (seesPrices ? { ...rest, price } : rest);
  return {
    ...namedRowOf(row, variant),
    variantId: variant.variantId,
    now: shown(figures),
    next: shown({
      quantity: change.quantity ?? figures.quantity,
      lowQuantity: change.lowQuantity ?? figures.lowQuantity,
      price: change.price ?? figures.price,
    }),
    version: versionOf(now, seesPrices),
  };
}
