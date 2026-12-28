import { ACTIVITY_ACTIONS, type AdjustStockBody } from '@cod/shared';
import { assertShelfHolds, movementsOfAdjustment } from '../domain/adjustment';
import type { StockCaller, StockDeskPorts } from '../domain/ports/stock-desk.port';
import { lockCountedItem } from './counted-item';
import type { StockItemWriter } from './stock-item-writer';

export class AdjustStockService {
  constructor(
    private readonly ports: StockDeskPorts,
    private readonly writer: StockItemWriter,
  ) {}

  async adjust(caller: StockCaller, itemId: string, adjustment: AdjustStockBody): Promise<string> {
    const counted = await lockCountedItem(this.ports, caller, itemId);
    const { variant } = counted;
    const levels = await this.ports.shelf.levelsOf(caller.scope, [variant.variantId]);
    assertShelfHolds(levels.get(variant.variantId)?.onHand ?? 0, adjustment.delta);

    for (const movement of movementsOfAdjustment(adjustment)) {
      await this.writer.record(caller, counted, movement, { note: adjustment.note ?? null });
    }
    await this.ports.activity.record(caller, {
      action: ACTIVITY_ACTIONS.STOCK_ADJUSTED,
      variant,
      summary: `Stock adjusted: ${variant.name}`,
      reason: adjustment.reason,
    });
    return variant.variantId;
  }

  async stopCounting(caller: StockCaller, itemId: string): Promise<void> {
    const { item, variant } = await lockCountedItem(this.ports, caller, itemId);
    await this.ports.shelf.stopCounting(caller.scope, variant.variantId);
    await this.ports.items.change(caller, item.id, { damagedQty: 0 });
    await this.ports.activity.record(caller, {
      action: ACTIVITY_ACTIONS.STOCK_COUNTING_STOPPED,
      variant,
      summary: `Stock counting stopped: ${variant.name}`,
    });
  }
}
