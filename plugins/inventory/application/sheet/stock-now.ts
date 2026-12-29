import { createHash } from 'node:crypto';
import { type SeenStockKey, seenStockKeyOf } from '@cod/shared';
import type { StockCaller, StockDeskPorts, StockItem } from '../../domain/ports/stock-desk.port';
import type { StockNow } from '../../domain/sheet-verdict';
import type { NamedRow } from './sheet-outcome';

export interface StandingStock {
  readonly item: StockItem | undefined;
  readonly now: StockNow;
}

const VERSION_LENGTH = 16;
const NEVER_COUNTED: StockNow = {
  isCounted: false,
  onHand: 0,
  atDefault: 0,
  shelfCounts: 0,
  lowQuantity: null,
  unitCost: null,
};

export async function standingOf(
  { items, shelf, places }: Pick<StockDeskPorts, 'items' | 'shelf' | 'places'>,
  caller: StockCaller,
  rows: readonly NamedRow[],
  counted: ReadonlySet<string>,
): Promise<ReadonlyMap<SeenStockKey, StandingStock>> {
  const variantIds = rows.map(({ variant }) => variant.variantId);
  const known = new Map((await items.ofVariants(caller, variantIds)).map((item) => [item.variantId, item]));
  const levels = await shelf.levelsOf(caller.scope, variantIds);
  const atDefault = await places.unitsAt(caller, variantIds);
  const atNamed = new Map<string, ReadonlyMap<string, number>>();
  for (const id of new Set(rows.flatMap(({ location }) => (location === undefined ? [] : [location.id])))) {
    atNamed.set(id, await places.unitsAt(caller, variantIds, id));
  }
  return new Map(
    rows.map(({ variant: { variantId }, location }) => {
      const item = known.get(variantId);
      const onHand = counted.has(variantId) ? (levels.get(variantId)?.onHand ?? 0) : null;
      const now = item === undefined ? NEVER_COUNTED : nowOf(item, onHand, atDefault.get(variantId) ?? 0);
      const here = location === undefined ? now : atLocation(now, atNamed.get(location.id)?.get(variantId) ?? 0);
      return [seenStockKeyOf({ variantId, locationId: location?.id }), { item, now: here }];
    }),
  );
}

const atLocation = (now: StockNow, units: number): StockNow => {
  const held = now.isCounted ? units : 0;
  return { ...now, onHand: held, atDefault: held };
};

const nowOf = (
  { shelfCounts, lowQuantity, unitCost }: StockItem,
  onHand: number | null,
  atDefault: number,
): StockNow => ({
  isCounted: onHand !== null,
  onHand: onHand ?? 0,
  atDefault,
  shelfCounts,
  lowQuantity,
  unitCost,
});

export function versionOf(
  { isCounted, onHand, shelfCounts, lowQuantity, unitCost }: StockNow,
  seesPrices: boolean,
): string {
  const seen = [isCounted, onHand, shelfCounts, lowQuantity, ...(seesPrices ? [unitCost] : [])];
  return createHash('sha256').update(JSON.stringify(seen)).digest('base64url').slice(0, VERSION_LENGTH);
}
