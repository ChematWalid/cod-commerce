import {
  FEATURE_KEYS,
  requireFeature,
  type StockFigures,
  seenStockKeyOf,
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
import { differsFrom, termsTakenWith, type VariantTerms, withoutTaken, changesNothing } from './sheet-figures';
import { locationsOfRows } from './sheet-locations';
import { heldUp, type NamedRow, namedRowOf, refusedByVerdict, refusedRow } from './sheet-outcome';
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
  readonly firstRows: ReadonlyMap<number, number>;
  readonly keptLowQuantityCount: number;
}

const keyOfRow = ({ variant, location }: NamedRow) =>
  seenStockKeyOf({ variantId: variant.variantId, locationId: location?.id });

class JudgedRows {
  readonly changes: ReviewedChange[] = [];
  readonly problems: StockSheetProblem[] = [];
  readonly unchangedRows: number[] = [];
  keptLowQuantityCount = 0;
  private readonly taken = new Map<string, VariantTerms>();

  constructor(private readonly rights: SheetRights) {}

  judge(each: NamedRow, now: StockNow): void {
    if (each.row.lowQuantity === 'blank' && now.lowQuantity !== null) this.keptLowQuantityCount += 1;
    const verdict = verdictOf(each.row, now);
    if (verdict.kind === 'refused') this.problems.push(refusedByVerdict(each, verdict));
    else if (verdict.kind === 'unchanged') this.unchangedRows.push(each.row.row);
    else this.add(each, now, verdict.change);
  }

  private add(each: NamedRow, now: StockNow, asked: SheetChange): void {
    const { variantId } = each.variant;
    const taken = this.taken.get(variantId);
    if (differsFrom(taken, asked)) {
      this.problems.push(refusedRow(each.row, each.variant, 'figures-differ').problem);
      return;
    }
    const change = withoutTaken(asked, taken);
    if (changesNothing(change)) {
      this.unchangedRows.push(each.row.row);
      return;
    }
    assertMayMake(change, this.rights);
    this.taken.set(variantId, termsTakenWith(taken, change));
    const view = changeViewOf(each, now, change, this.rights);
    this.changes.push({ ...each, isStart: !now.isCounted, view });
  }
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
    const { products, shelf, places } = this.ports;
    const locationOf = await locationsOfRows(places, caller, rows, rights);
    const { named, refused } = await resolvedRowsOf(products, caller, rows, locationOf);
    const ids = named.map(({ variant }) => variant.variantId);
    const standing = await standingOf(this.ports, caller, named, await shelf.countedAmong(caller.scope, ids));
    const judged = new JudgedRows(rights);
    judged.problems.push(...refused.map(({ problem }) => problem));
    for (const each of named) {
      const now = standing.get(keyOfRow(each))?.now;
      if (now !== undefined) judged.judge(each, now);
    }
    const { changes, problems, unchangedRows, keptLowQuantityCount } = judged;
    return { changes, problems, unchangedRows, firstRows: firstRowsOf(named), keptLowQuantityCount };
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

function firstRowsOf(named: readonly NamedRow[]): ReadonlyMap<number, number> {
  const firstOf = new Map<string, number>();
  return new Map(
    named.map(({ row, variant }) => {
      const first = firstOf.get(variant.variantId) ?? row.row;
      firstOf.set(variant.variantId, first);
      return [row.row, first] as const;
    }),
  );
}

function changeViewOf(
  { row, variant, location }: NamedRow,
  now: StockNow,
  change: SheetChange,
  { seesPrices }: SheetRights,
): StockSheetChange {
  const quantity = now.isCounted ? now.onHand : null;
  const figures = { quantity, lowQuantity: now.lowQuantity, price: now.unitCost };
  const shown = ({ price, ...rest }: Required<StockFigures>): StockFigures => (seesPrices ? { ...rest, price } : rest);
  return {
    ...namedRowOf(row, variant, location),
    variantId: variant.variantId,
    ...(location === undefined ? {} : { locationId: location.id }),
    now: shown(figures),
    next: shown({
      quantity: change.quantity ?? figures.quantity,
      lowQuantity: change.lowQuantity ?? figures.lowQuantity,
      price: change.price ?? figures.price,
    }),
    version: versionOf(now, seesPrices),
  };
}
