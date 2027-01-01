import type { StockItemView, UnitsInDoubtView } from '@cod/shared';
import type { DoubtedUnits } from './doubted-units';
import type { StockCaller, StockDeskPorts, StockItem, StockLevels } from '../domain/ports/stock-desk.port';

export interface StockSight {
  readonly levels: boolean;
  readonly prices: boolean;
}

export class StockItemViews {
  constructor(
    private readonly ports: Pick<StockDeskPorts, 'items' | 'shelf'>,
    private readonly doubts: Pick<DoubtedUnits, 'of'>,
  ) {}

  async ofItem(caller: StockCaller, itemId: string, sight: StockSight): Promise<StockItemView | undefined> {
    const item = await this.ports.items.findById(caller, itemId);
    return item === null ? undefined : (await this.of(caller, [item.variantId], sight))[0];
  }

  async of(caller: StockCaller, variantIds: readonly string[], sight: StockSight): Promise<StockItemView[]> {
    const items = await this.ports.items.ofVariants(caller, variantIds);
    const levels = await this.ports.shelf.levelsOf(caller.scope, variantIds);
    const doubts = await this.doubts.of(caller.scope, [caller.storeId], sight.levels ? variantIds : []);
    const byVariant = new Map(items.map((item) => [item.variantId, item]));
    return variantIds.flatMap((variantId) => {
      const item = byVariant.get(variantId);
      const level = levels.get(variantId);
      return item === undefined || level === undefined
        ? []
        : [{ ...stockItemViewOf(item, level, sight), ...inDoubtOf(doubts.get(variantId)) }];
    });
  }
}

export const inDoubtOf = (inDoubt: readonly UnitsInDoubtView[] | undefined): Pick<StockItemView, 'inDoubt'> =>
  inDoubt === undefined ? {} : { inDoubt };

export function stockItemViewOf(item: StockItem, { onHand, allocated }: StockLevels, sight: StockSight): StockItemView {
  const { id, variantId, damagedQty: damaged, lowQuantity, unitCost: price } = item;
  return {
    id,
    variantId,
    ...(sight.levels ? { onHand, allocated, sellable: onHand - allocated, damaged, lowQuantity } : {}),
    ...(sight.prices ? { price } : {}),
  };
}
