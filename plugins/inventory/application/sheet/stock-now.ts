import { createHash } from 'node:crypto';
import type { StockCaller, StockDeskPorts, StockItem } from '../../domain/ports/stock-desk.port';
import type { StockNow } from '../../domain/sheet-verdict';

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
  variantIds: readonly string[],
  counted: ReadonlySet<string>,
): Promise<ReadonlyMap<string, StandingStock>> {
  const known = new Map((await items.ofVariants(caller, variantIds)).map((item) => [item.variantId, item]));
  const levels = await shelf.levelsOf(caller.scope, variantIds);
  const atDefault = await places.unitsAt(caller, variantIds);
  return new Map(
    variantIds.map((variantId) => {
      const item = known.get(variantId);
      const onHand = counted.has(variantId) ? (levels.get(variantId)?.onHand ?? 0) : null;
      return [
        variantId,
        { item, now: item === undefined ? NEVER_COUNTED : nowOf(item, onHand, atDefault.get(variantId) ?? 0) },
      ];
    }),
  );
}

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
