import { ACTIVITY_ACTIONS, type AdjustStockBody } from '@cod/shared';
import { assertReceivedIfPaid, assertShelfHolds, movementsOfAdjustment } from '../domain/adjustment';
import type { StockCaller, StockDeskPorts, StockRequest } from '../domain/ports/stock-desk.port';
import { lockCountedItem } from './counted-item';
import { assertNoOpenShipment } from './no-open-shipment';
import { isRepeated } from './repeated-request';
import type { StockItemWriter } from './stock-item-writer';

export class AdjustStockService {
  constructor(
    private readonly ports: StockDeskPorts,
    private readonly writer: StockItemWriter,
  ) {}

  async adjust(caller: StockCaller, itemId: string, adjustment: AdjustStockBody, request: StockRequest): Promise<void> {
    assertReceivedIfPaid(adjustment);
    if (await isRepeated(this.ports, caller, request)) return;
    const counted = await lockCountedItem(this.ports, caller, itemId);
    const { variant } = counted;
    const { note = null, isAlreadyPaid } = adjustment;
    const { id: locationId } = await this.ports.places.openAt(caller, adjustment.locationId);
    const units = await this.ports.places.unitsAt(caller, [variant.variantId], locationId);
    assertShelfHolds(units.get(variant.variantId) ?? 0, adjustment.delta);

    for (const movement of movementsOfAdjustment(adjustment)) {
      await this.writer.record(caller, counted, movement, { note, isAlreadyPaid, locationId });
    }
    if (adjustment.delta === 0) await this.writer.counted(caller, variant, { locationId });
    await this.writer.adjusted(caller, variant, adjustment.reason);
  }

  async stopCounting(caller: StockCaller, itemId: string): Promise<void> {
    const { item, variant } = await lockCountedItem(this.ports, caller, itemId);
    await assertNoOpenShipment(this.ports, caller, [variant.variantId]);
    await this.ports.shelf.stopCounting(caller.scope, variant.variantId);
    await this.ports.items.change(caller, item.id, { damagedQty: 0 });
    await this.ports.places.forget(caller, variant.variantId);
    await this.writer.counted(caller, variant, 'damaged');
    await this.ports.storefront.changed(caller.scope, caller.storeId, variant.productId);
    await this.ports.activity.record(caller, {
      action: ACTIVITY_ACTIONS.STOCK_COUNTING_STOPPED,
      variant,
      summary: `Stock counting stopped: ${variant.name}`,
    });
  }
}
